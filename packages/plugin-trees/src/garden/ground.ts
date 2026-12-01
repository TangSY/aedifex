import {
  type AnyNode,
  type AnyNodeId,
  type BuildingNode,
  FLAT_GROUND_Y,
  type GeometryContext,
  getLevelElevations,
  getRenderableSlabPolygon,
  groundLevelOf,
  levelFrame,
  liftedManualSlab,
  persistedTerrainFieldOf,
  pointInPolygon2D,
  type SiteNode,
  type SlabNode,
  surfaceHeightAt,
  terrainFieldOf,
  withHostedCutterHoles,
} from '@aedifex/core'

export type GroundRead = {
  heightAt: (x: number, z: number) => number
  regionAt?: (x: number, z: number) => string | null
}

export function gardenContextNodes(ctx: GeometryContext): Readonly<Record<string, AnyNode>> {
  if (ctx.sceneNodes) return ctx.sceneNodes
  if (ctx.parent?.type !== 'site') return {}
  const nodes: Record<string, AnyNode> = {}
  const pending: AnyNode[] = [ctx.parent]
  let node = pending.pop()
  while (node) {
    if (!nodes[node.id]) {
      nodes[node.id] = node
      if ('children' in node && Array.isArray(node.children)) {
        for (const id of node.children as string[]) {
          const child = ctx.resolve(id as AnyNodeId)
          if (child) pending.push(child)
        }
      }
    }
    node = pending.pop()
  }
  return nodes
}

export function terrainGround(site: SiteNode | null, persisted = false): GroundRead {
  const field = persisted ? persistedTerrainFieldOf(site) : terrainFieldOf(site)
  return { heightAt: field ? (x, z) => surfaceHeightAt(field, x, z) : () => FLAT_GROUND_Y }
}

type Nodes = Readonly<Record<string, AnyNode>>

export function readGardenSlab(slab: SlabNode, nodes: Nodes): SlabNode {
  const resolved = liftedManualSlab(nodes, withHostedCutterHoles(slab, nodes))
  const siblings = Object.values(nodes).filter((node) => node.parentId === slab.parentId)
  return {
    ...resolved,
    polygon: getRenderableSlabPolygon(resolved, {
      walls: siblings.filter((node) => node.type === 'wall'),
      siblingSlabs: siblings.filter(
        (node): node is SlabNode => node.type === 'slab' && node.id !== slab.id,
      ),
    }),
  }
}

export function siteGardenGround({
  site,
  nodes,
  persisted,
}: {
  site: SiteNode | null
  nodes: Nodes
  persisted?: boolean
}): GroundRead {
  const terrain = terrainGround(site, persisted)
  if (!site) return terrain
  const childrenOf = (parentId: string) =>
    Object.values(nodes).filter((node) => node.parentId === parentId)
  const supports: { slab: SlabNode; top: number; toLocal: ReturnType<typeof levelFrame> }[] = []
  const addSlabs = (parentId: string, building: BuildingNode | null, base: number) => {
    const toLocal = levelFrame(building)
    for (const node of childrenOf(parentId)) {
      if (node.type !== 'slab' || node.recessed) continue
      const slab = readGardenSlab(node, nodes)
      if (slab.polygon.length >= 3) supports.push({ slab, top: base + slab.elevation, toLocal })
    }
  }
  addSlabs(site.id, null, 0)
  const scene = nodes as Record<AnyNodeId, AnyNode>
  const elevations = getLevelElevations(scene)
  for (const building of childrenOf(site.id)) {
    if (building.type !== 'building') continue
    if (Math.abs(building.rotation[0]) > 1e-9 || Math.abs(building.rotation[2]) > 1e-9) continue
    const level = groundLevelOf(scene, building.id)?.level
    if (!level) continue
    const elevation = elevations.get(level.id)
    if (elevation) addSlabs(level.id, building, building.position[1] + elevation.baseY)
  }
  if (!supports.length) return terrain
  supports.sort((a, b) => b.top - a.top || a.slab.id.localeCompare(b.slab.id))
  const supportAt = (x: number, z: number, elevation: number) =>
    supports.find(({ slab, top, toLocal }) => {
      if (top <= elevation) return false
      const point: [number, number] = [...toLocal(x, z)]
      return (
        pointInPolygon2D(point, slab.polygon) &&
        !slab.holes.some((hole) => pointInPolygon2D(point, hole))
      )
    })
  return {
    heightAt: (x, z) => {
      const elevation = terrain.heightAt(x, z)
      return supportAt(x, z, elevation)?.top ?? elevation
    },
    regionAt: (x, z) => {
      const support = supportAt(x, z, terrain.heightAt(x, z))
      return support ? `slab:${support.top}` : 'site'
    },
  }
}
