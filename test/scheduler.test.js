import { test, before, beforeEach, after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { initTestDb, resetTestDb, closeTestDb } from './setup.js'
import { pool } from '#src/db.js'
import { checkMonitor } from '#src/services/schedulerService.js'

before(async () => {
  await initTestDb()
})
beforeEach(async () => {
  await resetTestDb()
})
after(async () => {
  mock.restoreAll()
  await closeTestDb()
})

test('Scheduler: non-2xx response records false check and opens incident', async () => {
  // create a monitor
  const res = await pool.query("INSERT INTO monitors (name, url, expected_status) VALUES ('Test', 'http://fail.com', 200) RETURNING *")
  const monitor = res.rows[0]

  // mock fetch to return a 500 error
  mock.method(global, 'fetch', async () => ({ status: 500 }))

  // run the check
  await checkMonitor(monitor)

  // verify the check was recorded as failed
  const check = await pool.query('SELECT * FROM checks WHERE monitor_id = $1', [monitor.id])
  assert.equal(check.rows[0].ok, false)
  assert.equal(check.rows[0].status_code, 500)
  assert.match(check.rows[0].error, /Expected status 200, got 500/)

  // verify an incident was opened
  const incident = await pool.query('SELECT * FROM incidents WHERE monitor_id = $1', [monitor.id])
  assert.equal(incident.rowCount, 1)
  assert.equal(incident.rows[0].resolved_at, null)
})

test('Scheduler: timeout records false check and opens incident', async () => {
  const res = await pool.query("INSERT INTO monitors (name, url, expected_status) VALUES ('Test', 'http://timeout.com', 200) RETURNING *")
  const monitor = res.rows[0]

  // mock fetch to throw a TimeoutError
  mock.method(global, 'fetch', async () => {
    const err = new Error('Timeout')
    err.name = 'TimeoutError'
    throw err
  })

  await checkMonitor(monitor)

  const check = await pool.query('SELECT * FROM checks WHERE monitor_id = $1', [monitor.id])
  assert.equal(check.rows[0].ok, false)
  assert.equal(check.rows[0].error, 'Request timed out')

  const incident = await pool.query('SELECT * FROM incidents WHERE monitor_id = $1', [monitor.id])
  assert.equal(incident.rowCount, 1)
})

test('Scheduler: recovery resolves incident and opens no new one', async () => {
  const res = await pool.query("INSERT INTO monitors (name, url, expected_status) VALUES ('Test', 'http://recover.com', 200) RETURNING *")
  const monitor = res.rows[0]

  // first check fails
  mock.method(global, 'fetch', async () => ({ status: 500 }))
  await checkMonitor(monitor)

  let incident = await pool.query('SELECT * FROM incidents WHERE monitor_id = $1', [monitor.id])
  assert.equal(incident.rowCount, 1)

  // second check succeeds
  mock.method(global, 'fetch', async () => ({ status: 200 }))
  await checkMonitor(monitor)

  // incident should be resolved
  incident = await pool.query('SELECT * FROM incidents WHERE monitor_id = $1', [monitor.id])
  assert.equal(incident.rowCount, 1)
  assert.notEqual(incident.rows[0].resolved_at, null)

  // verify checks history
  const checks = await pool.query('SELECT * FROM checks WHERE monitor_id = $1 ORDER BY id ASC', [monitor.id])
  assert.equal(checks.rowCount, 2)
  assert.equal(checks.rows[0].ok, false)
  assert.equal(checks.rows[1].ok, true)
})

test('Scheduler: tick() does not throw when a check fails', async () => {
  await pool.query(
    "INSERT INTO monitors (name, url, expected_status) VALUES ('Test', 'http://failing.com', 200)"
  )
  mock.method(global, 'fetch', async () => { throw new Error('network down') })

  const { tick } = await import('#src/services/schedulerService.js')
  // This must NOT throw
  await tick()

  // verify the check was recorded
  const check = await pool.query('SELECT * FROM checks LIMIT 1')
  assert.equal(check.rowCount, 1)
  assert.equal(check.rows[0].ok, false)
})
