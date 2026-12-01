import {
  type AnyNode,
  type AnyNodeId,
  area,
  difference,
  footprintOutline,
  groundLevelOf,
  intersection,
  levelFootprintLoops,
  type MultiPolygon,
  type Polygon,
  siteFrame,
  union,
} from '@aedifex/core'
import type { LawnNode, PlantingNode } from '@aedifex/core/schema/nature'
import { plantingAreaOutline, plantingOrganicOutline } from '@aedifex/core/schema/nature'
import { readGardenSlab } from './ground'

const queryNodes = (nodes: Nodes, filter: { parentId: string; type?: AnyNode['type'] }) =>
  Object.values(nodes).filter(
    (node) => node.parentId === filter.parentId && (!filter.type || node.type === filter.type),
  )
const isSiteFlatwork = (node: AnyNode) =>
  typeof node.metadata === 'object' && node.metadata !== null && 'flatwork' in node.metadata

const flatworkType = (node: AnyNode) =>
  typeof node.metadata === 'object' && node.metadata !== null && 'flatwork' in node.metadata
    ? node.metadata.flatwork
    : null

export type LawnExclusion = {
  id: string
  category: 'property' | 'building' | 'paving' | 'planting'
  areaM2: number
}
type Obstacle = { id: string; category: LawnExclusion['category']; polygons: MultiPolygon }
type Nodes = Readonly<Record<string, AnyNode>>

function buildingObstacles(siteId: string, nodes: Nodes): Obstacle[] {
  const obstacles: Obstacle[] = []
  for (const building of queryNodes(nodes, { type: 'building', parentId: siteId })) {
    if (building.type !== 'building') continue
    const ground = groundLevelOf(nodes as Record<AnyNodeId, AnyNode>, building.id)?.level
    if (!ground) continue
    const toSite = siteFrame(building)
    const walls = queryNodes(nodes, { type: 'wall', parentId: ground.id })
    const loops = levelFootprintLoops(
      nodes,
      { ...ground, children: walls.map((wall) => wall.id) as typeof ground.children },
      building,
    )
    const slabs = queryNodes(nodes, { type: 'slab', parentId: ground.id })
    const courtyards = slabs.flatMap((slab) =>
      slab.type === 'slab' && !slab.recessed && !isSiteFlatwork(slab)
        ? readGardenSlab(slab, nodes).holes.map((hole) =>
            hole.map(([x, z]): [number, number] => [...toSite(x, z)]),
          )
        : [],
    )
    const shells: Polygon[] = footprintOutline(loops).map((ring) => ({
      outer: ring.map(([x, z]) => [x, z]),
      holes: courtyards,
    }))
    const bands: Polygon[] = loops.map((ring) => ({
      outer: ring.map(([x, z]) => [x, z]),
      holes: [],
    }))
    obstacles.push({
      id: building.id,
      category: 'building',
      polygons: union([...shells, ...bands]),
    })
    for (const slab of slabs) {
      if (slab.type !== 'slab' || slab.polygon.length < 3) continue
      const paving = ['walk', 'path', 'driveway', 'patio'].includes(String(flatworkType(slab)))
      if (!paving && isSiteFlatwork(slab)) continue
      const surface = readGardenSlab(slab, nodes)
      const toSitePoint = ([x, z]: [number, number]): [number, number] => [...toSite(x, z)]
      obstacles.push({
        id: paving ? slab.id : building.id,
        category: paving ? 'paving' : 'building',
        polygons: [
          {
            outer: surface.polygon.map(toSitePoint),
            holes: surface.holes.map((hole) => hole.map(toSitePoint)),
          },
        ],
      })
    }
  }
  return obstacles
}

export function gardenSurfaceObstacles(siteId: string, nodes: Nodes): Obstacle[] {
  const obstacles = buildingObstacles(siteId, nodes)
  for (const node of queryNodes(nodes, { parentId: siteId }).sort((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    if (node.type === 'slab' && node.polygon.length >= 3 && flatworkType(node) !== 'lawn') {
      const slab = readGardenSlab(node, nodes)
      obstacles.push({
        id: node.id,
        category: 'paving',
        polygons: [{ outer: slab.polygon, holes: slab.holes }],
      })
    }
  }
  return obstacles
}

function siteObstacles(siteId: string, nodes: Nodes): Obstacle[] {
  const obstacles = gardenSurfaceObstacles(siteId, nodes)
  for (const node of queryNodes(nodes, { parentId: siteId })) {
    const planting =
      (node.type as string) === 'trees:planting' ? (node as unknown as PlantingNode) : null
    if (planting) {
      const outline = plantingOrganicOutline(
        planting.outline ?? plantingAreaOutline(planting.area ?? 0, planting.center),
        planting.seed,
      )
      obstacles.push({
        id: node.id,
        category: 'planting',
        polygons: [{ outer: outline, holes: [] }],
      })
    }
  }
  return obstacles
}

export function retainedLawn(node: LawnNode, nodes: Nodes) {
  const requested = union([node.outline])
  const site = node.parentId ? nodes[node.parentId] : undefined
  const insideProperty =
    site?.type === 'site' && site.polygon.points.length >= 3
      ? intersection(requested, site.polygon.points)
      : requested
  const obstacles = node.parentId ? siteObstacles(node.parentId, nodes) : []
  const grouped = new Map<string, Obstacle>()
  for (const obstacle of obstacles) {
    const key = `${obstacle.category}:${obstacle.id}`
    const previous = grouped.get(key)
    grouped.set(
      key,
      previous
        ? { ...obstacle, polygons: union([previous.polygons, obstacle.polygons]) }
        : obstacle,
    )
  }
  const exclusions: LawnExclusion[] = []
  const propertyLoss = area(requested) - area(insideProperty)
  if (propertyLoss > 1e-6 && site)
    exclusions.push({ id: site.id, category: 'property', areaM2: propertyLoss })
  for (const obstacle of grouped.values()) {
    const areaM2 = area(intersection(insideProperty, obstacle.polygons))
    if (areaM2 > 1e-6) exclusions.push({ id: obstacle.id, category: obstacle.category, areaM2 })
  }
  const occupied = union([...grouped.values()].map((obstacle) => obstacle.polygons))
  const polygons = difference(insideProperty, occupied, { throwOnError: true })
  return { polygons, exclusions, requestedAreaM2: area(requested), retainedAreaM2: area(polygons) }
}
