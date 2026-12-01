import { outlineProblem, ROCK_LIMITS } from '@aedifex/core/schema/nature'
import type { RockFormInput, RockPoint } from './rock-form'

function mean(points: readonly RockPoint[]): RockPoint {
  const sum = points.reduce<RockPoint>((total, [x, z]) => [total[0] + x, total[1] + z], [0, 0])
  return [sum[0] / points.length, sum[1] / points.length]
}

/** The area centroid, or the mean of the corners for an outline with no area. */
export function rockCentre(outline: readonly RockPoint[]): RockPoint {
  let area = 0
  let cx = 0
  let cz = 0
  outline.forEach(([x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length] ?? [x, z]
    const cross = x * nz - nx * z
    area += cross
    cx += (x + nx) * cross
    cz += (z + nz) * cross
  })
  if (Math.abs(area) < 1e-9) return mean(outline)
  return [cx / (3 * area), cz / (3 * area)]
}

/** Shared by the registry and geometry builders before allocating any buffers. */
export function rockInputProblem(input: RockFormInput): string | null {
  if (input.polygon.length > ROCK_LIMITS.maxPoints) return 'has more than 64 corners'
  if (input.polygon.some(([x, z]) => !Number.isFinite(x) || !Number.isFinite(z)))
    return 'has non-finite corners'
  return (
    outlineProblem(input.polygon) ??
    (!(Number.isFinite(input.footY) && Number.isFinite(input.topY) && input.topY > input.footY)
      ? 'has an invalid vertical span'
      : null)
  )
}
