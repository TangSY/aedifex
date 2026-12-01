import type { AnyNode, FloorplanGeometry, GeometryContext, SceneSnapshot } from '@aedifex/core'
import {
  GardenNode,
  type PlantingPoint,
  plantingAreaOutline,
  plantingCentroid,
  plantingOrganicOutline,
} from '@aedifex/core/schema/nature'
import type { SitePlanContributor } from '@aedifex/editor'
import { gardenContextNodes } from './ground'
import { hedgeBands, hedgeLine } from './hedge-line'
import { retainedLawn } from './lawn-scene'

export const gardenOutline = (node: GardenNode): PlantingPoint[] => {
  switch (node.type) {
    case 'trees:lawn':
      return node.outline
    case 'trees:hedge':
      return node.path
    case 'trees:planting':
      return node.outline ?? plantingAreaOutline(node.area ?? 12, node.center)
    case 'trees:rock':
      return node.polygon
  }
}

export function gardenAnchor(node: GardenNode): PlantingPoint {
  if (node.type === 'trees:hedge') {
    const first = node.path[0]!
    const last = node.path[node.path.length - 1]!
    return [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2]
  }
  return plantingCentroid(gardenOutline(node))
}

function ringPath(points: PlantingPoint[]) {
  return `M${points.map(([x, z]) => `${+x.toFixed(3)} ${+z.toFixed(3)}`).join('L')}Z`
}

function boundaryHandles(points: PlantingPoint[]): FloorplanGeometry[] {
  return points.flatMap((point, index) => {
    const next = points[(index + 1) % points.length]!
    return [
      {
        kind: 'edge-handle',
        x1: point[0],
        y1: point[1],
        x2: next[0],
        y2: next[1],
        affordance: 'move-edge',
        payload: index,
      },
      {
        kind: 'midpoint-handle',
        point: [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2],
        affordance: 'add-vertex',
        payload: index,
      },
      {
        kind: 'endpoint-handle',
        point,
        state: 'idle',
        screenSized: true,
        affordance: 'move-vertex',
        payload: index,
      },
    ]
  })
}

export function buildGardenFloorplan(
  node: GardenNode,
  ctx: GeometryContext,
): FloorplanGeometry | null {
  const outline = gardenOutline(node)
  const view = ctx.viewState
  const marked = view?.selected || view?.highlighted
  const color = (fill: string, stroke: string) => ({
    fill: marked ? (view.palette.selectedFill ?? fill) : fill,
    stroke: marked
      ? view.palette.selectedStroke
      : view?.hovered
        ? view.palette.wallHoverStroke
        : stroke,
    fillOpacity: 0.62,
    strokeWidth: 1.15,
    strokeLinejoin: 'round' as const,
    vectorEffect: 'non-scaling-stroke' as const,
  })
  let body: FloorplanGeometry
  switch (node.type) {
    case 'trees:lawn': {
      const { polygons } = retainedLawn(node, gardenContextNodes(ctx))
      const d = polygons
        .flatMap(({ outer, holes }) => [outer, ...holes])
        .map(ringPath)
        .join('')
      if (!d && !view?.selected) return null
      body = d
        ? { kind: 'path', d, fillRule: 'evenodd', ...color(node.color, '#4e6d33') }
        : {
            kind: 'polygon',
            points: outline,
            ...color(node.color, '#4e6d33'),
            fill: 'none',
            strokeDasharray: '4 2',
          }
      break
    }
    case 'trees:hedge': {
      const bands = hedgeBands(hedgeLine(node), node.width)
      if (!bands.length) return null
      body = {
        kind: 'path',
        d: bands.flat().map(ringPath).join(''),
        fillRule: 'evenodd',
        ...color(node.leafColor, '#3f6b2c'),
      }
      break
    }
    case 'trees:planting':
      body = {
        kind: 'polygon',
        points: plantingOrganicOutline(outline, node.seed),
        ...color('#9c8a60', '#645841'),
      }
      break
    case 'trees:rock':
      body = { kind: 'polygon', points: outline, ...color('#b9b4aa', '#6f6a62') }
      break
  }
  if (!view?.selected || view.moving) return body
  return {
    kind: 'group',
    children: [
      body,
      { kind: 'move-handle', point: gardenAnchor(node) },
      ...(node.type === 'trees:rock' || node.type === 'trees:lawn' ? boundaryHandles(outline) : []),
    ],
  }
}

const ownedByVisibleSite = (node: AnyNode, siteId: string) =>
  node.parentId === siteId && node.visible !== false

export const treesSitePlanContributor: SitePlanContributor = (scene: SceneSnapshot) => {
  if (scene.hasExplicitPluginInstallState && !scene.installedPlugins.includes('aedifex:trees'))
    return null
  const site = Object.values(scene.nodes).find((node) => node.type === 'site')
  if (!site || site.visible === false) return null
  const ctx: GeometryContext = {
    parent: site,
    children: [],
    siblings: [],
    resolve: <N = AnyNode>(id: AnyNode['id']) => scene.nodes[id] as N | undefined,
    sceneNodes: scene.nodes,
  }
  const primitives: FloorplanGeometry[] = []
  for (const id of site.children) {
    const node = scene.nodes[id as AnyNode['id']]
    if (!node || !ownedByVisibleSite(node, site.id) || !(node.type as string).startsWith('trees:'))
      continue
    const result = GardenNode.safeParse(node)
    if (!result.success) continue
    const geometry = buildGardenFloorplan(result.data, ctx)
    if (geometry) primitives.push(geometry)
  }
  return { primitives }
}
