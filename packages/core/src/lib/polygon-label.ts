import { area, containsPoint, distanceToBoundary, type Polygon, type Ring } from './polygon-boolean'

export function polygonCentroid(polygon: Polygon): [number, number] {
  let weight = 0
  let x = 0
  let y = 0
  for (const [index, ring] of [polygon.outer, ...polygon.holes].entries()) {
    let crossSum = 0
    let ringX = 0
    let ringY = 0
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!
      const b = ring[(i + 1) % ring.length]!
      const cross = a[0] * b[1] - b[0] * a[1]
      crossSum += cross
      ringX += (a[0] + b[0]) * cross
      ringY += (a[1] + b[1]) * cross
    }
    if (crossSum === 0) continue
    const sign = Math.sign(crossSum) * (index === 0 ? 1 : -1)
    weight += sign * crossSum
    x += sign * ringX
    y += sign * ringY
  }
  return [x / (3 * weight), y / (3 * weight)]
}

const MAX_LABEL_CELLS = 100_000

function labelBounds(ring: Ring) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let longest = 0
  let normalX = 0
  let normalY = 0
  let previous = ring.at(-1)!
  for (const point of ring) {
    const [x, y] = point
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
    const length = Math.hypot(x - previous[0], y - previous[1])
    if (length > longest) {
      longest = length
      normalX = (previous[1] - y) / length
      normalY = (x - previous[0]) / length
    }
    previous = point
  }
  // Any inscribed circle fits between the two supporting lines parallel to
  // the longest edge. This bound stays tight even for a rotated corridor.
  const [ox, oy] = ring[0]!
  let low = 0
  let high = 0
  for (const [x, y] of ring) {
    const projection = (x - ox) * normalX + (y - oy) * normalY
    low = Math.min(low, projection)
    high = Math.max(high, projection)
  }
  const radiusLimit = Math.min(maxX - minX, maxY - minY, high - low) / 2
  return { minX, minY, maxX, maxY, radiusLimit }
}

// A very thin face may have no interior cell centre yet when the budget
// runs out. Between consecutive vertex heights, crossings alternate between
// solid and empty spans, including when the scan crosses a hole.
function interiorSpan({ outer, holes }: Polygon): [number, number] {
  const rings = [outer, ...holes]
  const heights = rings.flatMap((ring) => ring.map((point) => point[1])).sort((a, b) => a - b)
  let gap = 0
  let y = 0
  for (let i = 1; i < heights.length; i++) {
    const delta = heights[i]! - heights[i - 1]!
    if (delta > gap) {
      gap = delta
      y = heights[i - 1]! + gap / 2
    }
  }
  const crossings: number[] = []
  for (const ring of rings) {
    let a = ring.at(-1)!
    for (const b of ring) {
      if (a[1] > y !== b[1] > y) {
        crossings.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
      }
      a = b
    }
  }
  crossings.sort((a, b) => a - b)
  let best = outer[0]!
  let width = 0
  for (let i = 1; i < crossings.length; i += 2) {
    const span = crossings[i]! - crossings[i - 1]!
    if (span > width) {
      width = span
      best = [crossings[i - 1]! + span / 2, y]
    }
  }
  return best
}

export function polygonInteriorPoint(
  face: { polygon: Ring; holes?: Ring[] },
  preferCentroid = false,
): [number, number] {
  const polygon = [{ outer: face.polygon, holes: face.holes ?? [] }]
  if (face.polygon.length < 3 || area(polygon) <= 0) return face.polygon[0] ?? [0, 0]
  const centroid = polygonCentroid(polygon[0]!)
  if (
    preferCentroid &&
    containsPoint(polygon, centroid) &&
    distanceToBoundary(polygon, centroid) > 0
  )
    return centroid

  const { minX, minY, maxX, maxY, radiusLimit } = labelBounds(face.polygon)
  const cell = (x: number, y: number, half: number) => {
    const point: [number, number] = [x, y]
    const distance = distanceToBoundary(polygon, point) * (containsPoint(polygon, point) ? 1 : -1)
    return { point, half, distance, max: distance + half * Math.SQRT2 }
  }
  type Cell = ReturnType<typeof cell>
  const queue: Cell[] = []
  const push = (candidate: Cell) => {
    let index = queue.length
    queue.push(candidate)
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (queue[parent]!.max >= candidate.max) break
      queue[index] = queue[parent]!
      index = parent
    }
    queue[index] = candidate
  }
  const pop = () => {
    const first = queue[0]!
    const last = queue.pop()!
    if (queue.length) {
      let index = 0
      while (index * 2 + 1 < queue.length) {
        let child = index * 2 + 1
        if (child + 1 < queue.length && queue[child + 1]!.max > queue[child]!.max) child++
        if (last.max >= queue[child]!.max) break
        queue[index] = queue[child]!
        index = child
      }
      queue[index] = last
    }
    return first
  }
  let best = cell(face.polygon[0]![0], face.polygon[0]![1], 0)
  push(cell((minX + maxX) / 2, (minY + maxY) / 2, Math.max(maxX - minX, maxY - minY) / 2))
  // Stop at the best sampled point when a long, irregular face would keep
  // subdividing near-equivalent candidates across its entire length.
  let remaining = MAX_LABEL_CELLS
  while (queue.length && remaining > 0) {
    remaining--
    const current = pop()
    if (current.distance > best.distance) best = current
    if (best.distance > 0 && radiusLimit - best.distance <= 1e-9) break
    if (current.max - best.distance <= 0.001) break
    const half = current.half / 2
    for (const dx of [-half, half]) {
      for (const dy of [-half, half]) push(cell(current.point[0] + dx, current.point[1] + dy, half))
    }
  }
  return best.distance > 0 ? best.point : interiorSpan(polygon[0]!)
}
