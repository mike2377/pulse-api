import { Router } from 'express'
import {
  createMonitorSchema,
  updateMonitorSchema,
  monitorQuerySchema,
  idParamSchema,
  checksQuerySchema,
  uptimeQuerySchema,
  paginationQuerySchema
} from '#src/schemas/monitorSchemas.js'
import {
  createMonitor,
  getMonitorById,
  listMonitors,
  updateMonitor,
  deleteMonitor,
  getChecks,
  getUptimeStats,
  streamChecksCsv
} from '#src/services/monitorService.js'
import { getIncidentsForMonitor } from '#src/services/incidentService.js'
import { NotFoundError } from '#src/utils/errors.js'

export const monitorsRouter = Router()

monitorsRouter.post('/', async (req, res) => {
  const data = createMonitorSchema.parse(req.body)

  const monitor = await createMonitor({
    name: data.name,
    url: data.url,
    intervalSeconds: data.interval_seconds,
    expectedStatus: data.expected_status
  })

  res.status(201).json(monitor)
})

monitorsRouter.get('/', async (req, res) => {
  const { after, limit } = monitorQuerySchema.parse(req.query)
  const result = await listMonitors({ after, limit })
  res.json(result)
})

monitorsRouter.get('/:id', async (req, res) => {
  const { id } = idParamSchema.parse(req.params)

  const monitor = await getMonitorById(id)
  if (!monitor) throw new NotFoundError('Monitor not found')

  res.json(monitor)
})

monitorsRouter.patch('/:id', async (req, res) => {
  const { id } = idParamSchema.parse(req.params)
  const data = updateMonitorSchema.parse(req.body)

  const monitor = await updateMonitor(id, {
    name: data.name,
    url: data.url,
    intervalSeconds: data.interval_seconds,
    expectedStatus: data.expected_status,
    isActive: data.is_active
  })

  if (!monitor) throw new NotFoundError('Monitor not found')

  res.json(monitor)
})

monitorsRouter.delete('/:id', async (req, res) => {
  const { id } = idParamSchema.parse(req.params)

  const deleted = await deleteMonitor(id)
  if (!deleted) throw new NotFoundError('Monitor not found')

  res.status(204).end()
})

monitorsRouter.get('/:id/checks', async (req, res) => {
  const { id } = idParamSchema.parse(req.params)
  const { after, limit } = checksQuerySchema.parse(req.query)

  const monitor = await getMonitorById(id)
  if (!monitor) throw new NotFoundError('Monitor not found')

  const result = await getChecks(id, { after, limit })
  res.json(result)
})

monitorsRouter.get('/:id/checks.csv', async (req, res) => {
  const { id } = idParamSchema.parse(req.params)

  const monitor = await getMonitorById(id)
  if (!monitor) throw new NotFoundError('Monitor not found')

  await streamChecksCsv(id, res)
})

monitorsRouter.get('/:id/uptime', async (req, res) => {
  const { id } = idParamSchema.parse(req.params)
  const { window } = uptimeQuerySchema.parse(req.query)

  const monitor = await getMonitorById(id)
  if (!monitor) throw new NotFoundError('Monitor not found')

  // Convert "24h" to "24 hours" for Postgres interval
  const intervalStr = window.replace('h', ' hours').replace('d', ' days')

  const stats = await getUptimeStats(id, intervalStr)
  res.json({
    monitor_id: id,
    window,
    ...stats
  })
})

monitorsRouter.get('/:id/incidents', async (req, res) => {
  const { id } = idParamSchema.parse(req.params)
  const { after, limit } = paginationQuerySchema.parse(req.query)

  const monitor = await getMonitorById(id)
  if (!monitor) throw new NotFoundError('Monitor not found')

  const result = await getIncidentsForMonitor(id, { after, limit })
  res.json(result)
})
