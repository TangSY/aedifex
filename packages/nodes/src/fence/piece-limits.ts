// Limit generated detail only. The scene keeps its dimensions, spacing and pattern settings.
export const fenceLimits = {
  bays: 1000,
  uprights: 5000,
  rows: 500,
  segments: 5000,
  totalRowSegments: 100_000,
} as const

export function fenceSegmentCount(requested: number, rows = 1) {
  const perRow = Math.floor(fenceLimits.totalRowSegments / Math.max(1, rows))
  return Math.max(1, Math.min(requested, perRow, fenceLimits.segments))
}
