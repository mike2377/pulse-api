import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '#src/app.js'
import { initTestDb, resetTestDb, closeTestDb } from './setup.js'
import { pool } from '#src/db.js'

const app = createApp()

before(async () => {
  await initTestDb()
})
beforeEach(async () => {
  await resetTestDb()
})
after(async () => {
  await closeTestDb()
})

test('GET /status returns composed status page', async () => {
  await request(app).post('/monitors').send({ name: 'Up', url: 'http://up.com' })
  await pool.query("INSERT INTO monitors (name, url, is_active) VALUES ('Down', 'http://down.com', true)")

  // Open incident on monitor 2
  await pool.query("INSERT INTO incidents (monitor_id, cause) VALUES (2, 'timeout')")

  const res = await request(app).get('/status')
  assert.equal(res.status, 200)
  assert.equal(res.body.monitors.length, 2)

  // Find the monitor by name to avoid index/ordering
  const downMonitor = res.body.monitors.find((m) => m.name === 'Down')
  const upMonitor = res.body.monitors.find((m) => m.name === 'Up')

  assert.equal(downMonitor.status, 'down')
  assert.equal(downMonitor.open_incident.cause, 'timeout')

  assert.equal(upMonitor.status, 'unknown')
})

test('GET /incidents returns all incidents globally', async () => {
  const mRes = await request(app).post('/monitors').send({ name: 'I', url: 'http://i.com' })
  await pool.query("INSERT INTO incidents (monitor_id, cause) VALUES ($1, 'down')", [mRes.body.id])

  const res = await request(app).get('/incidents')
  assert.equal(res.status, 200)
  assert.equal(res.body.data.length, 1)
  assert.equal(res.body.data[0].cause, 'down')
  assert.equal(res.body.next_cursor, null)
})

test('GET /monitors/:id/incidents returns incidents for a specific monitor', async () => {
  const mRes = await request(app).post('/monitors').send({ name: 'M', url: 'http://m.com' })
  await pool.query("INSERT INTO incidents (monitor_id, cause) VALUES ($1, 'timeout')", [mRes.body.id])

  const res = await request(app).get(`/monitors/${mRes.body.id}/incidents`)
  assert.equal(res.status, 200)
  assert.equal(res.body.data.length, 1)
  assert.equal(res.body.data[0].cause, 'timeout')
  assert.equal(res.body.next_cursor, null)
})
