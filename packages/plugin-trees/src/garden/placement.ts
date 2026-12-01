import type { AnyNode, AnyNodeId, BuildingNode, SiteNode } from '@aedifex/core'
import type { PlantingPoint } from '@aedifex/core/schema/nature'
import { type GardenKind, GardenNode } from '@aedifex/core/schema/nature'
import { LawnBuildError, planLawn } from './lawn'
import { retainedLawn } from './lawn-scene'

type Nodes = Readonly<Record<string, AnyNode>>

export function gardenSiteFrame(nodes: Nodes, activeLevelId: AnyNodeId | null) {
  const level = activeLevelId ? nodes[activeLevelId] : undefined
  const parent = level?.parentId ? nodes[level.parentId] : undefined
  const building: BuildingNode | null = parent?.type === 'building' ? parent : null
  const owner = building?.parentId ? nodes[building.parentId] : undefined
  const sites = Object.values(nodes).filter((node): node is SiteNode => node.type === 'site')
  return { building, site: owner?.type === 'site' ? owner : sites.length === 1 ? sites[0]! : null }
}

const rockRadii = [1.5, 1.2, 1.55, 1.3, 1.5, 1.15, 1.45, 1.25]

export function rockFootprintAt([x, z]: PlantingPoint): PlantingPoint[] {
  return rockRadii.map((radius, index) => {
    const angle = (index / rockRadii.length) * Math.PI * 2
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius]
  })
}

export function gardenPlacementInput(kind: GardenKind, points: PlantingPoint[]) {
  switch (kind) {
    case 'trees:lawn':
    case 'trees:planting':
      return { outline: points }
    case 'trees:hedge':
      return { path: points }
    case 'trees:rock':
      return { polygon: points[0] ? rockFootprintAt(points[0]) : [] }
  }
}

export function validateGardenEdit({
  input,
  nodes,
  checkLawnWork = false,
}: {
  input: unknown
  nodes: Nodes
  checkLawnWork?: boolean
}): { node: GardenNode; error?: never } | { node?: never; error: string } {
  const result = GardenNode.safeParse(input)
  if (!result.success) {
    return { error: result.error.issues[0]?.message ?? 'Invalid garden geometry.' }
  }
  const node = result.data
  if (!node.parentId || nodes[node.parentId]?.type !== 'site') {
    return { error: 'Choose a site before placing an outdoor object.' }
  }
  if (node.type === 'trees:lawn') {
    try {
      if (checkLawnWork) planLawn(node, nodes)
      else if (!retainedLawn(node, nodes).polygons.length)
        return { error: 'The lawn has no open ground inside the property.' }
    } catch (error) {
      if (error instanceof LawnBuildError) return { error: error.message }
      throw error
    }
  }
  return { node }
}
