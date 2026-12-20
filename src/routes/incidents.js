import { Router } from 'express'
import { getAllIncidents } from '#src/services/incidentService.js'
import { paginationQuerySchema } from '#src/schemas/monitorSchemas.js'

export const incidentsRouter = Router()

incidentsRouter.get('/', async (req, res) => {
  const { after, limit } = paginationQuerySchema.parse(req.query)
  const result = await getAllIncidents({ after, limit })
  res.json(result)
})
