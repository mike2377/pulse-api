import { pool } from '#src/db.js'

export async function handleIncident (monitorId, isOk, errorMessage = null) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // check if there is ongoing incident
    const existing = await client.query(
      `SELECT id FROM incidents 
       WHERE monitor_id = $1 AND resolved_at IS NULL 
       FOR UPDATE`,
      [monitorId]
    )

    const hasOpenIncident = existing.rowCount > 0

    if (!isOk && !hasOpenIncident) {
      // monitor is down and no incident open
      await client.query('INSERT INTO incidents (monitor_id, cause) VALUES ($1, $2)', [monitorId, errorMessage])
    } else if (isOk && hasOpenIncident) {
      // monitor is up and there is an open incident
      await client.query('UPDATE incidents SET resolved_at = now() WHERE id = $1', [existing.rows[0].id])
    }

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function getAllIncidents ({ after, limit }) {
  const result = await pool.query(
    `SELECT * FROM incidents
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

export async function getIncidentsForMonitor (monitorId, { after, limit }) {
  const result = await pool.query(
    `SELECT * FROM incidents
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
