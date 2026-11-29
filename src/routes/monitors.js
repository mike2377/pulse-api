import { Router } from 'express'
import { createMonitorSchema, updateMonitorSchema, monitorQuerySchema, idParamSchema } from '#src/schemas/monitorSchemas.js'
import { createMonitor, getMonitorById, listMonitors, updateMonitor, deleteMonitor } from '#src/services/monitorService.js'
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
