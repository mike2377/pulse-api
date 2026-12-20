// Helper to build the keyset pagination response.
// This avoids code duplication (JSCPD) between monitors and checks.
export function buildPaginatedResponse (rows, limit) {
  const hasMore = rows.length > limit
  const data = hasMore ? rows.slice(0, limit) : rows
  const nextCursor = hasMore ? data[data.length - 1].id : null
  return { data, next_cursor: nextCursor }
}
