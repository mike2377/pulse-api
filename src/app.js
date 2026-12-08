import express from 'express'
import { pool } from '#src/db.js'
import { errorHandler } from '#src/middleware/errorHandler.js'
import { monitorsRouter } from '#src/routes/monitors.js'
import { incidentsRouter } from '#src/routes/incidents.js'
import { statusRouter } from '#src/routes/status.js'

export function createApp () {
  const app = express()
  app.use(express.json({ limit: '16kb' }))

  // Health check
  app.get('/health', async (req, res) => {
    try {
      await pool.query('SELECT 1')
      res.json({ status: 'ok', database: 'ok' })
    } catch (err) {
      console.error('DB ERROR:', err)
      res.status(503).json({ status: 'error', database: 'unreachable' })
    }
  })

  // Routes
  app.use('/monitors', monitorsRouter)
  app.use('/incidents', incidentsRouter)
  app.use('/status', statusRouter)

  app.get('/', (req, res) => {
    res.json({ name: 'Pulse API', status: 'running', docs: '/docs' })
  })

  // Catch-all 404
  app.use((req, res) => {
    res.status(404).json({ error: 'not_found', message: 'Route not found' })
  })

  app.use(errorHandler)
  return app
}
