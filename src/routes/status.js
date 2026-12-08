import { Router } from 'express'
import { pool } from '#src/db.js'

export const statusRouter = Router()

statusRouter.get('/', async (req, res) => {
  const result = await pool.query(
    `SELECT
       m.id, m.name, m.url, m.is_active,
       (SELECT row_to_json(c) FROM (
         SELECT ok, status_code, latency_ms, checked_at, error
         FROM checks WHERE monitor_id = m.id ORDER BY checked_at DESC LIMIT 1
       ) c) AS latest_check,
       (SELECT row_to_json(i) FROM (
         SELECT id, started_at, cause
         FROM incidents WHERE monitor_id = m.id AND resolved_at IS NULL LIMIT 1
       ) i) AS open_incident
     FROM monitors m
     WHERE m.is_active = true
     ORDER BY m.name ASC`
  )

  const data = result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    url: row.url,
    status: row.open_incident ? 'down' : row.latest_check ? (row.latest_check.ok ? 'up' : 'down') : 'unknown',
    latest_check: row.latest_check,
    open_incident: row.open_incident
  }))

  res.json({
    timestamp: new Date().toISOString(),
    monitors: data
  })
})
