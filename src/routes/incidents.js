import { Router } from 'express'
import { getAllIncidents } from '#src/services/incidentService.js'

export const incidentsRouter = Router()

incidentsRouter.get('/', async (req, res) => {
  const incidents = await getAllIncidents()
  res.json(incidents)
})
