import { ROCK_LIMITS } from './rock-limits'

type RockPoint = [number, number]

const OUTLINE_MIN_AREA = 0.25

function segmentsCross(a: RockPoint, b: RockPoint, c: RockPoint, d: RockPoint): boolean {
  const side = (p: RockPoint, q: RockPoint, r: RockPoint) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/** Why an outline cannot stand for a rock: fewer than three corners, no area, or crossing itself. */
export function outlineProblem(outline: readonly RockPoint[]): string | null {
  if (outline.length < ROCK_LIMITS.minPoints) return 'has fewer than three corners'
  const doubled = outline.reduce((sum, [x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length] ?? [x, z]
    return sum + x * nz - nx * z
  }, 0)
  if (Math.abs(doubled) / 2 < OUTLINE_MIN_AREA) return 'has almost no area'
  for (let i = 0; i < outline.length; i++)
    for (let j = i + 2; j < outline.length; j++) {
      if (i === 0 && j === outline.length - 1) continue
      const [a, b] = [outline[i], outline[(i + 1) % outline.length]]
      const [c, d] = [outline[j], outline[(j + 1) % outline.length]]
      if (a && b && c && d && segmentsCross(a, b, c, d)) return 'crosses itself'
    }
  return null
}
