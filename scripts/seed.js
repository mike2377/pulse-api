import 'dotenv/config'
import pg from 'pg'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })

await client.connect()
try {
  const existing = await client.query('SELECT COUNT(*)::int AS n FROM monitors')
  if (existing.rows[0].n > 0) {
    console.log('[seed] database already has monitors, skipping')
    await client.end()
    process.exit(0)
  }

  const monitors = [
    { name: 'Example', url: 'https://example.com', interval_seconds: 60 },
    { name: 'Google', url: 'https://google.com', interval_seconds: 60 },
    { name: 'Broken', url: 'https://httpstat.us/500', interval_seconds: 30 }
  ]

  for (const m of monitors) {
    await client.query(
      'INSERT INTO monitors (name, url, interval_seconds) VALUES ($1, $2, $3)',
      [m.name, m.url, m.interval_seconds]
    )
  }

  console.log(`[seed] inserted ${monitors.length} demo monitors`)
} finally {
  await client.end()
}
