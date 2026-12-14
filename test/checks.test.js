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

test('GET /monitors/:id/checks returns paginated checks', async () => {
  const mRes = await request(app).post('/monitors').send({ name: 'T', url: 'http://test.com' })
  const mId = mRes.body.id

  for (let i = 0; i < 3; i++) {
    await pool.query('INSERT INTO checks (monitor_id, ok) VALUES ($1, true)', [mId])
  }

  const res = await request(app).get(`/monitors/${mId}/checks?limit=2`)
  assert.equal(res.status, 200)
  assert.equal(res.body.data.length, 2)
  assert.ok(res.body.next_cursor)
})

test('GET /monitors/:id/uptime returns stats', async () => {
  const mRes = await request(app).post('/monitors').send({ name: 'T', url: 'http://test.com' })
  const mId = mRes.body.id

  await pool.query('INSERT INTO checks (monitor_id, ok, latency_ms) VALUES ($1, true, 100)', [mId])
  await pool.query('INSERT INTO checks (monitor_id, ok, latency_ms) VALUES ($1, false, 200)', [mId])

  const res = await request(app).get(`/monitors/${mId}/uptime?window=1h`)
  assert.equal(res.status, 200)
  assert.equal(res.body.uptime_percentage, 50.0)
  assert.equal(res.body.avg_latency_ms, 150)
})

test('GET /monitors/:id/checks.csv streams valid CSV', async () => {
  const mRes = await request(app).post('/monitors').send({ name: 'CSV', url: 'http://csv.com' })
  const mId = mRes.body.id
  await pool.query('INSERT INTO checks (monitor_id, ok, status_code, latency_ms) VALUES ($1, true, 200, 42)', [mId])

  const res = await request(app).get(`/monitors/${mId}/checks.csv`)
  assert.equal(res.status, 200)
  assert.match(res.headers['content-type'], /text\/csv/)
  assert.match(res.headers['content-disposition'], /checks\.csv/)
  const lines = res.text.trim().split('\n')
  assert.equal(lines[0], 'id,checked_at,ok,status_code,latency_ms,error')
  assert.equal(lines.length, 2)
})
