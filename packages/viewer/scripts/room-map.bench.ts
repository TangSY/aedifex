import { type MapRoom, RoomMap } from '../src/lib/daylight/room-map'

// Alternate two states of a local edit. Compare the resulting GPU inputs
// against the previous implementation independently of the build timings.
const levels = Array.from({ length: 4 }, (_, i) => ({ building: 0, y: i * 3.2 }))
function layout(offset: number): MapRoom[] {
  return levels.flatMap((_, level) =>
    Array.from({ length: 64 }, (_, i): MapRoom => {
      const x = (i % 8) * 5
      const z = Math.floor(i / 8) * 5
      const right = x + 4.8 + (level === 0 && i === 0 ? offset : 0)
      return {
        level,
        polygon: [
          [x, z],
          [right, z],
          [right, z + 4.8],
          [x, z + 4.8],
        ],
      }
    }),
  )
}
const states = [layout(0), layout(0.1)]
const map = new RoomMap()
const samples: number[] = []
for (let i = 0; i < 40; i++) {
  const start = performance.now()
  map.build(levels, states[i % 2]!)
  if (i >= 9) samples.push(performance.now() - start)
  if (i >= 38)
    console.log(
      i % 2,
      [map.u.atlas, map.u.index, map.u.levels].map((n) => Bun.hash(n.value.image.data)),
    )
}
console.log('median ms', samples.sort((a, b) => a - b)[15])
map.dispose()
