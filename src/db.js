import pg from 'pg'
import { config } from '#src/config.js'

const url = new URL(config.databaseUrl)
// strip channel_binding for Neon compatibility
url.searchParams.delete('channel_binding')

// required SSL by Neon but not for local postgres
const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === 'db' || !url.hostname.includes('.')

export const pool = new pg.Pool({
  connectionString: url.toString(),
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30_000
})

pool.on('error', (err) => {
  console.log('Unexpected database error:', err)
})
