import type { AnyNodeDefinition, NodeDefinition, ToolHint } from '@aedifex/core'
import {
  type GardenKind,
  HedgeNode,
  LawnNode,
  PlantingNode,
  RockNode,
} from '@aedifex/core/schema/nature'
import type { FloorplanNodeExtension } from '@aedifex/editor'
import { useGardenAuthoring } from './authoring-store'
import { gardenCatalog } from './catalog'
import { buildGardenFloorplan } from './floorplan'
import { gardenFloorplanAffordances, gardenFloorplanMoveTarget } from './movement'
import {
  hedgeParametrics,
  lawnParametrics,
  plantingParametrics,
  rockParametrics,
} from './parametrics'
import { rockFootprintAt } from './placement'
import {
  buildHedgeGeometry,
  buildLawnGeometry,
  buildPlantingGeometry,
  buildRockGeometry,
  staticGardenGeometry,
} from './portable-geometry'

const capabilities = {
  exterior: true,
  drawTool: true,
  selectable: { hitVolume: 'mesh' },
  deletable: true,
  duplicable: false,
  presettable: false,
  hostable: { parents: ['site'] },
  surfaces: { hosting: false },
} as const

const cancel: ToolHint = { key: 'Esc', label: 'Cancel' }
const drawHints = (label: string, minimum: number): ToolHint[] => [
  { key: 'Left click', label: 'Add a point' },
  { key: 'Enter', label, minDraftVertices: minimum },
  { key: 'Backspace', label: 'Remove the last point' },
  cancel,
]

function gardenDefinition(kind: GardenKind) {
  const { image, ...presentation } = gardenCatalog[kind]
  return {
    kind,
    schemaVersion: 1,
    category: 'site' as const,
    capabilities,
    snapProfile: 'structural' as const,
    geometryChildTypes: [],
    floorplan: buildGardenFloorplan,
    floorplanScope: 'site' as const,
    floorplanMoveTarget: gardenFloorplanMoveTarget,
    tool: () => import('./canvas-tool'),
    affordanceTools: { move: () => import('./canvas-move') },
    extensions: {
      'aedifex:editor/floorplan': {
        tool: () => import('./plan-tool'),
      } satisfies FloorplanNodeExtension,
      'aedifex:viewer': { family: 'site' },
    },
    presentation: { ...presentation, icon: { kind: 'url', src: image } as const, hidden: true },
    mcp: { description: presentation.description },
  }
}

const withoutIdentity = <T extends { id: string; type: string }>(node: T) => {
  const { id: _id, type: _type, ...defaults } = node
  return defaults
}

const lawnBrushMode = (mode: 'draw' | 'brush') => ({
  subscribe: (onChange: () => void) => useGardenAuthoring.subscribe(onChange),
  value: () => useGardenAuthoring.getState().mode === mode,
})

const rectangle: [number, number][] = [
  [-2, -2],
  [2, -2],
  [2, 2],
  [-2, 2],
]

export const lawnDefinition: NodeDefinition<typeof LawnNode> = {
  ...gardenDefinition('trees:lawn'),
  schema: LawnNode,
  defaults: () => withoutIdentity(LawnNode.parse({ outline: rectangle })),
  system: { module: () => import('./site-system') },
  floorplanDependencies: (_node, nodes) =>
    Object.values(nodes)
      .filter((node) =>
        ['site', 'building', 'level', 'slab', 'wall', 'trees:planting'].includes(node.type),
      )
      .map((node) => node.id),
  affordanceTools: {
    move: () => import('./canvas-move'),
    selection: () => import('./boundary-editor'),
  },
  floorplanAffordances: gardenFloorplanAffordances,
  geometry: buildLawnGeometry,
  bakeGeometry: staticGardenGeometry(buildLawnGeometry),
  parametrics: lawnParametrics,
  toolHints: [
    ...drawHints('Finish the lawn', 3).map((hint) =>
      hint.key === 'Esc' ? hint : { ...hint, visible: lawnBrushMode('draw') },
    ),
    { key: 'Drag', label: 'Paint one stroke', visible: lawnBrushMode('brush') },
  ],
}

export const hedgeDefinition: NodeDefinition<typeof HedgeNode> = {
  ...gardenDefinition('trees:hedge'),
  schema: HedgeNode,
  defaults: () =>
    withoutIdentity(
      HedgeNode.parse({
        path: [
          [-2, 0],
          [2, 0],
        ],
      }),
    ),
  geometry: buildHedgeGeometry,
  bakeGeometry: staticGardenGeometry(buildHedgeGeometry),
  parametrics: hedgeParametrics,
  toolHints: drawHints('Plant the hedge', 2),
}

export const plantingDefinition: NodeDefinition<typeof PlantingNode> = {
  ...gardenDefinition('trees:planting'),
  schema: PlantingNode,
  defaults: () => withoutIdentity(PlantingNode.parse({ area: 12 })),
  geometry: buildPlantingGeometry,
  bakeGeometry: staticGardenGeometry(buildPlantingGeometry),
  parametrics: plantingParametrics,
  toolHints: drawHints('Plant the bed', 3),
}

export const rockDefinition: NodeDefinition<typeof RockNode> = {
  ...gardenDefinition('trees:rock'),
  schema: RockNode,
  defaults: () => withoutIdentity(RockNode.parse({ polygon: rockFootprintAt([0, 0]) })),
  geometry: buildRockGeometry,
  bakeGeometry: staticGardenGeometry(buildRockGeometry),
  affordanceTools: {
    move: () => import('./canvas-move'),
    selection: () => import('./boundary-editor'),
  },
  floorplanAffordances: gardenFloorplanAffordances,
  parametrics: rockParametrics,
  toolHints: [{ key: 'Left click', label: 'Place rock' }, cancel],
}

export const gardenDefinitions = [
  lawnDefinition,
  hedgeDefinition,
  plantingDefinition,
  rockDefinition,
] as unknown as AnyNodeDefinition[]
