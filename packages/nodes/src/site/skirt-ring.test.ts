import { expect, test } from 'bun:test'
import { createTerrainField } from '@aedifex/core'
import { buildTerrainSkirt, skirtRing } from './terrain-geometry'

test('a dense terrain skirt preserves even short edges and closes on the first corner', () => {
  const field = createTerrainField({ cols: 3, rows: 3, spacing: 0.0001 })
  const lot = [
    [0, 0],
    [17, 0],
    [17, 1],
    [16, 1],
    [16, 5],
    [0, 5],
  ] as const
  const ring = skirtRing(field, lot)
  expect(ring.length / 2).toBeLessThanOrEqual(65_536)
  expect(ring.length / 2).toBeGreaterThan(65_500)
  let corner = 0
  for (let i = 0; i < ring.length; i += 2) {
    const point = lot[corner]
    if (point && ring[i] === point[0] && ring[i + 1] === point[1]) corner++
  }
  expect(corner).toBe(lot.length)
  const { positions } = buildTerrainSkirt(field, ring)
  expect(positions.slice(-6)).toEqual(positions.slice(0, 6))
  expect(positions.every(Number.isFinite)).toBe(true)
})
