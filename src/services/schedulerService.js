import { pool } from '#src/db.js'
import { handleIncident } from '#src/services/incidentService.js'

export async function checkMonitor (monitor) {
  const start = Date.now()
  let ok = false
  let statusCode = null
  let error = null

  try {
    // 5 second timeout to prevent hanging
    const res = await fetch(monitor.url, { signal: AbortSignal.timeout(5000) })
    statusCode = res.status
    ok = statusCode === monitor.expected_status
    if (!ok) {
      error = `Expected status ${monitor.expected_status}, got ${statusCode}`
    }
  } catch (err) {
    // network error or timeout
    error = err.name === 'TimeoutError' ? 'Request timed out' : err.message
  }

  const latencyMs = Date.now() - start

  // record the check
  await pool.query(
    `INSERT INTO checks (monitor_id, ok, status_code, latency_ms, error)
     VALUES ($1, $2, $3, $4, $5)`,
    [monitor.id, ok, statusCode, latencyMs, error]
  )

  // handle incident
  await handleIncident(monitor.id, ok, error)
}

export async function tick () {
  // find active monitor
  const { rows: monitors } = await pool.query(
    `SELECT m.* FROM monitors m 
     LEFT JOIN LATERAL (
       SELECT checked_at FROM checks c WHERE c.monitor_id = m.id
       ORDER BY checked_at DESC LIMIT 1
     ) last_check ON true
     WHERE m.is_active = true
       AND (last_check.checked_at IS NULL OR last_check.checked_at < now() - (m.interval_seconds || ' seconds')::interval)`
  )

  // run checks concurrently but don't let one failure stop the others
  for (const monitor of monitors) {
    try {
      await checkMonitor(monitor)
    } catch (err) {
      console.error(`Failed to check monitor ${monitor.id}:`, err)
    }
  }
}
