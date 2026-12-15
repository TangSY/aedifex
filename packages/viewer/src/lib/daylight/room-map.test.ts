import { expect, test } from 'bun:test'
import { type MapRoom, RoomMap } from './room-map'

const levels = [
  { building: 0, y: 0 },
  { building: 0, y: 3.2 },
]
function square(start: number, end: number): MapRoom['polygon'] {
  return [
    [start, start],
    [end, start],
    [end, end],
    [start, end],
  ]
}

test('warm rows preserve atlas, room queries and opening callbacks after moves and reversals', () => {
  const map = new RoomMap()
  const hole = square(2, 4)
  const lower = { level: 0, polygon: square(0, 8), holes: [hole] }
  const upper = { level: 1, polygon: square(0, 8) }
  const rooms: MapRoom[] = [lower, upper, { level: 1, polygon: square(1, 2) }]
  const triangles = new Float64Array([8, 0, 8, 8, 8.1, 0])
  const walls = [{ level: 0, triangles }]
  const build = (target: RoomMap) => {
    const edges: string[] = []
    target.build(
      levels,
      rooms,
      (tile) => {
        edges.push(
          [tile.level, tile.x0, tile.z0, tile.i0, tile.uniform, Bun.hash(tile.cells)].join('|'),
        )
      },
      walls,
    )
    return edges
  }
  const check = () => {
    const fresh = new RoomMap()
    expect(build(map)).toEqual(build(fresh))
    for (const texture of ['index', 'atlas', 'levels'] as const)
      expect(map.u[texture].value.image.data).toEqual(fresh.u[texture].value.image.data)
    for (const y of [1, 4]) {
      for (let i = -1; i < 90; i++)
        expect(map.roomAt(i / 10, y, 3)).toBe(fresh.roomAt(i / 10, y, 3))
    }
    fresh.dispose()
    return map.reusedRows
  }
  expect(check()).toBe(0)
  const full = check()
  expect(full).toBeGreaterThan(0)
  triangles[0] = 7.85
  expect(check()).toBeLessThan(full)
  triangles[0] = 8
  check()
  hole[0]![0] = 1
  expect(check()).toBeLessThan(full)
  hole[0]![0] = 2
  check()
  rooms.reverse()
  check()
  rooms.pop()
  walls.pop()
  check()
  upper.polygon[0]![0] = -2.5
  check()
  expect(check()).toBeGreaterThan(0)
  map.dispose()
  expect(map.reusedRows).toBe(0)
})

test('decimal elevations and offsets do not request the same GPU upload twice', () => {
  const map = new RoomMap()
  map.build(levels, [{ level: 1, polygon: square(0, 4) }])
  const show = (offset: number) => {
    map.setPresentation([0, offset], [true, true], [false, true])
    return map.u.levels.value.version
  }
  const initial = show(0.1)
  expect(show(0.1)).toBe(initial)
  expect(show(0.2)).toBe(initial + 1)
  expect(show(0.2)).toBe(initial + 1)
  map.dispose()
})
