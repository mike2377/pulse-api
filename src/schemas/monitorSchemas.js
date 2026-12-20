import { z } from 'zod'

// reusable pagination schema shared by monitors and checks listings.
// avoids JSCPD duplication between monitorQuerySchema and checksQuerySchema.
export const paginationQuerySchema = z.object({
  after: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})

// Legacy name kept for existing imports
export const monitorQuerySchema = paginationQuerySchema
export const checksQuerySchema = paginationQuerySchema

export const createMonitorSchema = z.object({
  name: z.string().min(1).max(120),
  url: z.string().url().refine(
    (val) => val.startsWith('http://') || val.startsWith('https://'),
    { message: 'URL must use http or https' }
  ),
  interval_seconds: z.number().int().min(10).max(3600).default(60),
  expected_status: z.number().int().min(100).max(599).default(200)
})

// fields are optional for a patch
export const updateMonitorSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  url: z.string().url().refine(
    (val) => val.startsWith('http://') || val.startsWith('https://'),
    { message: 'URL must use http or https' }
  ).optional(),
  interval_seconds: z.number().int().min(10).max(3600).optional(),
  expected_status: z.number().int().min(100).max(599).optional(),
  is_active: z.boolean().optional()
})

// Used to validate :id params
export const idParamSchema = z.object({
  id: z.coerce.number().int().positive()
})

export const uptimeQuerySchema = z.object({
  window: z.string()
    .regex(/^\d+(h|d)$/, 'Window must be e.g. 1h or 24h')
    .refine(
      (val) => {
        const num = parseInt(val, 10)
        if (val.endsWith('d')) return num <= 90
        return num <= 90 * 24
      },
      { message: 'Window cannot exceed 90 days' }
    )
    .default('24h')
})
