import { z } from 'zod'
import { HedgeNode } from './hedge-schema'
import { LawnNode } from './lawn-schema'
import { PlantingNode } from './planting-schema'
import { RockNode } from './rock-schema'

export { HEDGE_LIMITS, HedgeGap, HedgeNode } from './hedge-schema'
export { LAWN_STROKE_BUDGET_MESSAGE, lawnStrokePointCount } from './lawn-limits'
export { LAWN_LIMITS, LawnFlower, LawnNode, LawnStroke } from './lawn-schema'
export {
  PLANTING_DEFAULT_PLANTS,
  PLANTING_LIMITS,
  PlantingNode,
  PlantingSpecies,
} from './planting-schema'
export { ROCK_LIMITS, RockNode } from './rock-schema'

export const GARDEN_KINDS = ['trees:lawn', 'trees:hedge', 'trees:planting', 'trees:rock'] as const
export type GardenKind = (typeof GARDEN_KINDS)[number]
export const GardenNode = z.discriminatedUnion('type', [
  LawnNode,
  HedgeNode,
  PlantingNode,
  RockNode,
])
export type GardenNode = z.infer<typeof GardenNode>

export function isGardenKind(kind: string): kind is GardenKind {
  return (GARDEN_KINDS as readonly string[]).includes(kind)
}

export * from './planting-outline'
export { outlineProblem } from './rock-outline'
export * from './seeded-noise'
export { TreeNode, TreePreset, TreeSize, TreeType } from './tree-schema'
