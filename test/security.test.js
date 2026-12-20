import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '#src/app.js'
import { initTestDb, resetTestDb, closeTestDb } from './setup.js'
import { pool } from '#src/db.js'

const app = createApp()

before(async () => { await initTestDb() })
beforeEach(async () => { await resetTestDb() })
after(async () => { await closeTestDb() })

test('SQL injection in monitor name is stored as literal string', async () => {
  const payload = "'; DROP TABLE monitors; --"

  const res = await request(app).post('/monitors').send({
    name: payload,
    url: 'https://example.com'
  })

  assert.equal(res.status, 201)
  assert.equal(res.body.name, payload)

  // The monitors table must still exist and be queryable
  const list = await request(app).get('/monitors')
  assert.equal(list.status, 200)
  assert.equal(list.body.data.length, 1)
  assert.equal(list.body.data[0].name, payload)

  // And the row count must be exactly 1 (no injection side effect)
  const count = await pool.query('SELECT COUNT(*)::int AS n FROM monitors')
  assert.equal(count.rows[0].n, 1)
})
