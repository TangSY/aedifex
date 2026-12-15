import {
  type AnyNode,
  gridAxisIntersection,
  projectOnGridAxis,
  type StructuralGridNode,
} from '@aedifex/core'

export type StructuralGridPoint = readonly [x: number, z: number]

export type StructuralGridSnap = {
  point: [number, number]
  distance: number
  kind: 'intersection' | 'line'
  axes: StructuralGridNode[]
  reference: string
}

export const STRUCTURAL_GRID_SNAP_DISTANCE_M = 0.25
export const STRUCTURAL_GRID_REFERENCE_TOLERANCE_M = 0.02

export function collectStructuralGridAxes(
  nodes: Readonly<Record<string, AnyNode>>,
  levelId: string | null | undefined,
): StructuralGridNode[] {
  if (!levelId) return []
  return Object.values(nodes).filter(
    (node): node is StructuralGridNode =>
      node.type === 'structural-grid' && node.parentId === levelId && node.visible !== false,
  )
}

export function formatStructuralGridReference(axes: readonly StructuralGridNode[]): string {
  const labels = [...new Set(axes.map((axis) => axis.label.trim()).filter(Boolean))]
  labels.sort((left, right) => {
    const leftFamily = structuralGridLabelSortFamily(left)
    const rightFamily = structuralGridLabelSortFamily(right)
    if (leftFamily !== rightFamily) return leftFamily - rightFamily
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
  })
  return labels.join('-')
}

export function resolveStructuralGridSnap(
  point: StructuralGridPoint,
  axes: readonly StructuralGridNode[],
  maxDistance = STRUCTURAL_GRID_SNAP_DISTANCE_M,
): StructuralGridSnap | null {
  let nearestIntersection: StructuralGridSnap | null = null

  for (let firstIndex = 0; firstIndex < axes.length; firstIndex += 1) {
    const first = axes[firstIndex]
    if (!first) continue
    for (let secondIndex = firstIndex + 1; secondIndex < axes.length; secondIndex += 1) {
      const second = axes[secondIndex]
      if (!second) continue
      const intersection = gridAxisIntersection(first, second)
      if (!intersection) continue
      const distance = pointDistance(point, intersection)
      if (
        distance > maxDistance ||
        (nearestIntersection && distance >= nearestIntersection.distance)
      ) {
        continue
      }
      nearestIntersection = {
        point: intersection,
        distance,
        kind: 'intersection',
        axes: [first, second],
        reference: formatStructuralGridReference([first, second]),
      }
    }
  }

  if (nearestIntersection) return nearestIntersection

  let nearestLine: StructuralGridSnap | null = null
  for (const axis of axes) {
    const projected = projectOnGridAxis(axis, point)?.point ?? axis.start
    const distance = pointDistance(point, projected)
    if (distance > maxDistance || (nearestLine && distance >= nearestLine.distance)) continue
    nearestLine = {
      point: projected,
      distance,
      kind: 'line',
      axes: [axis],
      reference: formatStructuralGridReference([axis]),
    }
  }
  return nearestLine
}

export function resolveStructuralGridReference(
  point: StructuralGridPoint,
  axes: readonly StructuralGridNode[],
  tolerance = STRUCTURAL_GRID_REFERENCE_TOLERANCE_M,
): string | null {
  const matching = axes.filter(
    (axis) =>
      pointDistance(point, projectOnGridAxis(axis, point)?.point ?? axis.start) <= tolerance,
  )
  const reference = formatStructuralGridReference(matching)
  return reference || null
}

function structuralGridLabelSortFamily(label: string): number {
  if (/^[A-Za-z]+$/.test(label)) return 0
  if (/^\d+$/.test(label)) return 1
  return 2
}

function pointDistance(first: StructuralGridPoint, second: StructuralGridPoint): number {
  return Math.hypot(second[0] - first[0], second[1] - first[1])
}
