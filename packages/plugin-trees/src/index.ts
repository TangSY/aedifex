import type { AnyNodeDefinition, Plugin } from '@aedifex/core'
import type { EditorHostPanel } from '@aedifex/editor'
// Side-effect: subscribes the panel store to `selection:find-node` so the
// host's "find in catalog" lands on the right Nature section (see find-sync.ts).
import './find-sync'
import { GARDEN_KINDS } from '@aedifex/core/schema/nature'
import { NATURE_ICON } from './art'
import { treeDefinition } from './definition'
import { flowerDefinition } from './flower-definition'
import { gardenDefinitions } from './garden/definitions'
import { grassDefinition } from './grass-definition'

/**
 * The trees plugin manifest — the entire public surface of this package. A host
 * loads it through the same `loadPlugin` path the built-ins use. The manifest
 * contributes procedural plants and Site landscaping;
 * the separately exported `treesHostPanel` is registered by editor hosts.
 * Cast mirrors the built-in bundle: `AnyNodeDefinition` is the hand-maintained
 * union today; the registry derives it post-migration.
 */
export const treesPlugin: Plugin = {
  id: 'aedifex:trees',
  apiVersion: 2,
  nodes: [
    treeDefinition as unknown as AnyNodeDefinition,
    flowerDefinition as unknown as AnyNodeDefinition,
    grassDefinition as unknown as AnyNodeDefinition,
    ...gardenDefinitions,
  ],
}

export const treesHostPanel: EditorHostPanel = {
  id: 'aedifex:trees:trees',
  pluginId: 'aedifex:trees',
  kinds: ['trees:tree', 'trees:flower', 'trees:grass', ...GARDEN_KINDS],
  defaultInstalled: true,
  label: 'Nature',
  icon: { kind: 'url', src: NATURE_ICON },
  component: () => import('./presets-panel'),
}

export {
  GARDEN_KINDS,
  type GardenKind,
  GardenNode,
  HedgeNode,
  isGardenKind,
  LawnNode,
  PlantingNode,
  RockNode,
} from '@aedifex/core/schema/nature'
// NOTE: no re-export from './geometry' — it imports ez-tree, which touches
// `document` at module scope and would crash SSR (this barrel is eagerly
// imported by host bootstraps). Lazy client modules import it directly.
export { treeDefinition } from './definition'
export { flowerDefinition } from './flower-definition'
export { FlowerNode, FlowerPreset } from './flower-schema'
export {
  hedgeDefinition,
  lawnDefinition,
  plantingDefinition,
  rockDefinition,
} from './garden/definitions'
export { treesSitePlanContributor } from './garden/floorplan'
export { grassDefinition } from './grass-definition'
export { GrassNode, GrassPreset } from './grass-schema'
export { TreeNode, TreePreset } from './schema'
