import { pool } from '#src/db.js'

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
