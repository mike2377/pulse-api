import { pool } from '#src/db.js'
import { writeCsvHeader, writeCsvRow } from '#src/utils/csv.js'

export async function createMonitor ({ name, url, intervalSeconds, expectedStatus }) {
  const result = await pool.query(
    `INSERT INTO monitors (name, url, interval_seconds, expected_status)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [name, url, intervalSeconds, expectedStatus]
  )
  return result.rows[0]
}

export async function getMonitorById (id) {
  const result = await pool.query('SELECT * FROM monitors WHERE id = $1', [id])
  return result.rows[0] ?? null
}

export async function listMonitors ({ after, limit }) {
  const result = await pool.query(
    `SELECT * FROM monitors
     WHERE ($1::int IS NULL OR id < $1)
     ORDER BY id DESC
     LIMIT $2`,
    [after || null, limit + 1]
  )

  const hasMore = result.rows.length > limit
  const data = hasMore ? result.rows.slice(0, limit) : result.rows
  const nextCursor = hasMore ? data[data.length - 1].id : null

  return { data, next_cursor: nextCursor }
}

export async function updateMonitor (id, updates) {
  // We use COALESCE to update only the provided fields or pass null if undefine
  const result = await pool.query(
    `UPDATE monitors
     SET name = COALESCE($1, name),
         url = COALESCE($2, url),
         interval_seconds = COALESCE($3, interval_seconds),
         expected_status = COALESCE($4, expected_status),
         is_active = COALESCE($5, is_active)
     WHERE id = $6
     RETURNING *`,
    [
      updates.name ?? null,
      updates.url ?? null,
      updates.intervalSeconds ?? null,
      updates.expectedStatus ?? null,
      updates.isActive ?? null,
      id
    ]
  )
  return result.rows[0] ?? null
}

export async function deleteMonitor (id) {
  const result = await pool.query('DELETE FROM monitors WHERE id = $1 RETURNING id', [id])
  return result.rowCount > 0
}

export async function getChecks (monitorId, { after, limit }) {
  const result = await pool.query(
    `SELECT * FROM checks
     WHERE monitor_id = $1 AND ($2::int IS NULL OR id < $2)
     ORDER BY id DESC
     LIMIT $3`,
    [monitorId, after || null, limit + 1]
  )

  const hasMore = result.rows.length > limit
  const data = hasMore ? result.rows.slice(0, limit) : result.rows
  const nextCursor = hasMore ? data[data.length - 1].id : null

  return { data, next_cursor: nextCursor }
}

export async function getUptimeStats (monitorId, windowInterval) {
  // windowInterval is a Postgres interval string, e.g., "24 hours"
  const result = await pool.query(
    `SELECT
       COUNT(*)::int AS total_checks,
       SUM(CASE WHEN ok THEN 1 ELSE 0 END)::int AS successful_checks,
       ROUND((SUM(CASE WHEN ok THEN 1 ELSE 0 END)::numeric / NULLIF(COUNT(*), 0)) * 100, 2)::float AS uptime_percentage,
       AVG(latency_ms)::int AS avg_latency_ms,
       PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms)::int AS p95_latency_ms
     FROM checks
     WHERE monitor_id = $1 AND checked_at >= now() - ($2)::interval`,
    [monitorId, windowInterval]
  )
  return result.rows[0]
}

export async function streamChecksCsv (monitorId, res) {
  writeCsvHeader(res, ['id', 'checked_at', 'ok', 'status_code', 'latency_ms', 'error'], 'checks.csv')

  const BATCH = 1000
  let after = null

  while (true) {
    const result = await pool.query(
      `SELECT * FROM checks
       WHERE monitor_id = $1 AND ($2::int IS NULL OR id < $2)
       ORDER BY id DESC LIMIT $3`,
      [monitorId, after, BATCH]
    )

    if (result.rows.length === 0) break

    for (const row of result.rows) {
      writeCsvRow(res, [row.id, row.checked_at.toISOString(), row.ok, row.status_code, row.latency_ms, row.error])
    }

    after = result.rows[result.rows.length - 1].id
    if (result.rows.length < BATCH) break
  }
  res.end()
}
