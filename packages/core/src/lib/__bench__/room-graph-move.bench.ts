import { WallNode } from '../../schema'
import { detectOpenWallEnds, extractRooms } from '../room-graph'

// The digest includes face order, holes, wall spans and diagnostics.
// Timings isolate the room extraction stage of a move and its reversal.
const level = 'level_benchmark'
function grid(offset: number) {
  const walls: WallNode[] = []
  function point(i: number, j: number) {
    return [i * 4 + (i === 5 ? offset : 0), j * 4]
  }
  for (let i = 0; i <= 10; i++) {
    for (let j = 0; j <= 10; j++) {
      const start = point(i, j)
      const add = (end: number[]) =>
        walls.push(
          WallNode.parse({
            id: `wall_${walls.length}`,
            parentId: level,
            start,
            end,
          }),
        )
      if (i < 10) add(point(i + 1, j))
      if (j < 10) add(point(i, j + 1))
    }
  }
  return walls
}

const original = grid(0)
const moved = grid(0.25)
for (const walls of [moved, original]) {
  const nodes = Object.fromEntries(walls.map((w) => [w.id, w]))
  const ends = detectOpenWallEnds(nodes, level)
  const rooms = extractRooms(walls)
  if (rooms.length !== 100 || ends.length) throw Error('Unexpected grid topology')
  const samples: number[] = []
  for (let i = 0; i < 25; i++) {
    const start = performance.now()
    const result = extractRooms(walls)
    const elapsed = performance.now() - start
    if (i >= 4) samples.push(elapsed)
    if (result.length !== 100) throw Error('Unstable room count')
  }
  console.log(
    walls === moved ? 'move' : 'restore',
    samples.sort((a, b) => a - b)[10],
    Bun.hash(JSON.stringify({ rooms, ends })),
  )
}
