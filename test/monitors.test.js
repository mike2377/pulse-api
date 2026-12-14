import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '#src/app.js'
import { initTestDb, resetTestDb, closeTestDb } from './setup.js'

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

const validMonitor = {
  name: 'Google',
  url: 'https://google.com',
  interval_seconds: 60,
  expected_status: 200
}

test('POST /monitors creates a monitor', async () => {
  const res = await request(app).post('/monitors').send(validMonitor)
  assert.equal(res.status, 201)
  assert.equal(res.body.name, 'Google')
  // Default value
  assert.equal(res.body.is_active, true)
})

test('POST /monitors rejects invalid URL', async () => {
  const res = await request(app)
    .post('/monitors')
    .send({ ...validMonitor, url: 'not-a-url' })
  assert.equal(res.status, 400)
})

test('POST /monitors rejects invalid interval', async () => {
  const res = await request(app)
    .post('/monitors')
    .send({ ...validMonitor, interval_seconds: 5 })
  // Must be >= 10
  assert.equal(res.status, 400)
})

test('GET /monitors/:id returns a monitor', async () => {
  const createRes = await request(app).post('/monitors').send(validMonitor)
  const res = await request(app).get(`/monitors/${createRes.body.id}`)

  assert.equal(res.status, 200)
  assert.equal(res.body.id, createRes.body.id)
})

test('PATCH /monitors/:id updates a monitor', async () => {
  const createRes = await request(app).post('/monitors').send(validMonitor)
  const res = await request(app).patch(`/monitors/${createRes.body.id}`).send({ name: 'Google Updated', is_active: false })

  assert.equal(res.status, 200)
  assert.equal(res.body.name, 'Google Updated')
  assert.equal(res.body.is_active, false)
})

test('DELETE /monitors/:id deletes a monitor', async () => {
  const createRes = await request(app).post('/monitors').send(validMonitor)

  const delRes = await request(app).delete(`/monitors/${createRes.body.id}`)
  assert.equal(delRes.status, 204)

  const getRes = await request(app).get(`/monitors/${createRes.body.id}`)
  assert.equal(getRes.status, 404)
})

test('GET /monitors returns paginated monitors', async () => {
  await request(app)
    .post('/monitors')
    .send({ ...validMonitor, name: 'Monitor 1' })
  await request(app)
    .post('/monitors')
    .send({ ...validMonitor, name: 'Monitor 2' })
  await request(app)
    .post('/monitors')
    .send({ ...validMonitor, name: 'Monitor 3' })

  const res = await request(app).get('/monitors?limit=2')
  assert.equal(res.status, 200)
  assert.equal(res.body.data.length, 2)
  assert.ok(res.body.next_cursor)
})

test('GET /health returns 200 when database is reachable', async () => {
  const res = await request(app).get('/health')
  assert.equal(res.status, 200)
  assert.equal(res.body.status, 'ok')
  assert.equal(res.body.database, 'ok')
})
