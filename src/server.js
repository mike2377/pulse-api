import { createApp } from '#src/app.js'
import { config } from '#src/config.js'
import { pool } from '#src/db.js'
import { tick } from '#src/services/schedulerService.js'

const app = createApp()

const server = app.listen(config.port, () => {
  console.log(`Pulse API listening on http://localhost:${config.port} (${config.nodeEnv})`)

  // start the background scheduler loops and run every 5 seconds
  setInterval(async () => {
    try {
      await tick()
    } catch (err) {
      console.error('Scheduler loop error:', err)
    }
  }, 5000)
})

// shutdown
async function shutdown (signal) {
  console.log(`\n${signal} received, shutting down...`)
  server.close(async () => {
    await pool.end()
    console.log('Server closed')
    process.exit(0)
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
