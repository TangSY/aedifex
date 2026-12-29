import { expect, test } from 'bun:test'
import { containsPoint, distanceToBoundary, type Ring } from './polygon-boolean'
import { polygonInteriorPoint } from './polygon-label'

function measureLabel(ring: Ring) {
  let reads = 0
  const polygon = ring.slice()
  Object.defineProperty(polygon, 0, {
    get() {
      reads++
      return ring[0]
    },
  })
  const point = polygonInteriorPoint({ polygon })
  const footprint = [{ outer: ring, holes: [] }]
  expect(containsPoint(footprint, point)).toBe(true)
  return { reads, clearance: distanceToBoundary(footprint, point) }
}

test('axis-aligned and diagonal corridors reach full clearance without tracing the entire ridge', () => {
  for (const [x, y] of [
    [1, 0],
    [0.8, 0.6],
  ] as const) {
    const endX = x * 30_000
    const endY = y * 30_000
    const result = measureLabel([
      [0, 0],
      [endX, endY],
      [endX - y * 3, endY + x * 3],
      [-y * 3, x * 3],
    ])
    expect(result.clearance).toBeCloseTo(1.5, 6)
    expect(result.reads).toBeLessThan(100)
  }
})

test('an L-shaped gallery with many equal candidates stops with an interior label', () => {
  const result = measureLabel([
    [0, 0],
    [1_000_000, 0],
    [1_000_000, 2],
    [2, 2],
    [2, 1_000_000],
    [0, 1_000_000],
  ])
  expect(result.clearance).toBeGreaterThan(0.95)
  expect(result.reads).toBeLessThan(3_000_000)
})

test('a thin courtyard keeps its label out of the central void', () => {
  const outer: Ring = [
    [0, 0],
    [500_000, 0],
    [500_000, 500_000],
    [0, 500_000],
  ]
  const holes: Ring[] = [
    [
      [2, 2],
      [499_998, 2],
      [499_998, 499_998],
      [2, 499_998],
    ],
  ]
  const point = polygonInteriorPoint({ polygon: outer, holes })
  expect(containsPoint([{ outer, holes }], point)).toBe(true)
  expect(distanceToBoundary([{ outer, holes }], point)).toBeGreaterThan(0.95)
})
