import {
  type AnyNode,
  type AnyNodeId,
  type FloorplanAffordance,
  type FloorplanMoveTarget,
  type SceneApi,
  siteFrame,
  snapPointToGrid,
  useLiveNodeOverrides,
} from '@aedifex/core'
import type { GardenNode, PlantingPoint } from '@aedifex/core/schema/nature'
import { isGridSnapActive, useDrawingView, useEditor } from '@aedifex/editor'
import { useViewer } from '@aedifex/viewer'
import { gardenAnchor, gardenOutline } from './floorplan'
import { gardenSiteFrame, validateGardenEdit } from './placement'

type GardenPatch = Record<string, unknown>
type BoundaryAction = 'move-vertex' | 'move-edge' | 'add-vertex' | 'delete-vertex'

export function snapGardenPoint(point: PlantingPoint, altKey = false): PlantingPoint {
  return !altKey && isGridSnapActive()
    ? [...snapPointToGrid(point, useEditor.getState().gridSnapStep)]
    : point
}

export function translateGardenNode({
  node,
  to,
}: {
  node: GardenNode
  to: PlantingPoint
}): GardenPatch {
  const [x, z] = gardenAnchor(node)
  const move = ([px, pz]: PlantingPoint): PlantingPoint => [px + to[0] - x, pz + to[1] - z]
  switch (node.type) {
    case 'trees:lawn':
      return {
        outline: node.outline.map(move),
        strokes: node.strokes.map((stroke) => ({
          ...stroke,
          points: stroke.points.map(move),
        })),
      }
    case 'trees:hedge':
      return { path: node.path.map(move) }
    case 'trees:planting':
      return node.outline ? { outline: node.outline.map(move) } : { center: move(node.center) }
    case 'trees:rock':
      return { polygon: node.polygon.map(move) }
  }
}

export function updateGardenPreview({
  nodeId,
  patch,
  sceneApi,
}: {
  nodeId: AnyNodeId
  patch: GardenPatch | null
  sceneApi: SceneApi
}) {
  const live = useLiveNodeOverrides.getState()
  if (patch) live.set(nodeId, patch)
  else live.clear(nodeId)
  sceneApi.markDirty(nodeId)
}

export function startGardenEdit(node: GardenNode, sceneApi?: SceneApi) {
  const nodeId = node.id as unknown as AnyNodeId
  let previous: GardenPatch | null = null
  let next: GardenPatch | null = null
  const preview = (patch: GardenPatch) => {
    if (!sceneApi) return
    const result = validateGardenEdit({ input: { ...node, ...patch }, nodes: sceneApi.nodes() })
    next = result.node ? patch : null
    if (next) {
      previous = next
      updateGardenPreview({ nodeId, patch: next, sceneApi })
    }
  }
  return {
    nodeId,
    affectedIds: [nodeId],
    preview,
    canCommit: () => next !== null,
    commit() {
      if (!sceneApi || !next) return
      const stored = sceneApi.get(nodeId)
      const nodes = sceneApi.nodes()
      if (
        stored &&
        stored.parentId === node.parentId &&
        validateGardenEdit({
          input: { ...stored, ...next },
          nodes,
          checkLawnWork: node.type === 'trees:lawn',
        }).node
      ) {
        sceneApi.update(nodeId, next as Partial<AnyNode>)
      }
      updateGardenPreview({ nodeId, patch: null, sceneApi })
    },
    clear() {
      if (sceneApi && previous) updateGardenPreview({ nodeId, patch: null, sceneApi })
    },
  }
}

function floorplanTransform(node: GardenNode, nodes: Readonly<Record<string, AnyNode>>) {
  const { building } = gardenSiteFrame(nodes, useViewer.getState().selection.levelId)
  return siteFrame(
    useDrawingView.getState().drawingType !== 'site-plan' && building?.parentId === node.parentId
      ? building
      : null,
  )
}

export const gardenFloorplanMoveTarget: FloorplanMoveTarget<GardenNode> = ({
  node,
  nodes,
  sceneApi,
}) => {
  const toSite = floorplanTransform(node, nodes)
  const edit = startGardenEdit(node, sceneApi)
  return {
    ...edit,
    apply({ planPoint, modifiers }) {
      const to = snapGardenPoint([...toSite(...planPoint)], modifiers.altKey)
      edit.preview(translateGardenNode({ node, to }))
    },
  }
}

type BoundaryNode = Extract<GardenNode, { type: 'trees:lawn' | 'trees:rock' }>

export const gardenBoundaryPatch = (node: BoundaryNode, points: PlantingPoint[]): GardenPatch =>
  node.type === 'trees:lawn' ? { outline: points } : { polygon: points }

function boundaryAffordance(action: BoundaryAction): FloorplanAffordance<BoundaryNode> {
  return {
    start({ node, nodes, sceneApi, payload, initialPlanPoint }) {
      const edit = startGardenEdit(node, sceneApi)
      const toSite = floorplanTransform(node, nodes)
      const origin = toSite(...initialPlanPoint)
      const points = gardenOutline(node).slice()
      const index = typeof payload === 'number' ? payload : -1
      const after = (index + 1) % points.length
      const a = points[index]
      const b = points[after]
      if (action === 'delete-vertex' && a && points.length > 3) {
        edit.preview(
          gardenBoundaryPatch(
            node,
            points.filter((_, at) => at !== index),
          ),
        )
      }
      return {
        ...edit,
        apply({ planPoint, modifiers }) {
          if (!a || !b || action === 'delete-vertex') return
          const point = snapGardenPoint([...toSite(...planPoint)], modifiers.altKey)
          if (action === 'add-vertex') {
            const expanded = points.slice()
            expanded.splice(index + 1, 0, point)
            edit.preview(gardenBoundaryPatch(node, expanded))
            return
          }
          if (action === 'move-vertex') {
            edit.preview(
              gardenBoundaryPatch(
                node,
                points.map((p, at) => (at === index ? point : p)),
              ),
            )
            return
          }
          const length = Math.hypot(b[0] - a[0], b[1] - a[1])
          if (length < 1e-6) return
          const nx = (a[1] - b[1]) / length
          const nz = (b[0] - a[0]) / length
          const distance = (point[0] - origin[0]) * nx + (point[1] - origin[1]) * nz
          edit.preview(
            gardenBoundaryPatch(
              node,
              points.map(([x, z], at) =>
                at === index || at === after ? [x + nx * distance, z + nz * distance] : [x, z],
              ),
            ),
          )
        },
      }
    },
  }
}

export const gardenFloorplanAffordances = {
  'move-vertex': boundaryAffordance('move-vertex'),
  'add-vertex': boundaryAffordance('add-vertex'),
  'move-edge': boundaryAffordance('move-edge'),
  'delete-vertex': boundaryAffordance('delete-vertex'),
}
