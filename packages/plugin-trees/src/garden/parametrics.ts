import { type AnyNodeId, type ParametricDescriptor, useScene } from '@aedifex/core'
import {
  type GardenNode,
  HEDGE_LIMITS,
  type HedgeNode,
  LAWN_LIMITS,
  type LawnNode,
  type PlantingNode,
  ROCK_LIMITS,
  type RockNode,
} from '@aedifex/core/schema/nature'

function randomize(node: GardenNode) {
  const roll = Math.floor(Math.random() * 10_000)
  const seed = roll === node.seed ? (roll + 1) % 10_000 : roll
  useScene.getState().updateNode(node.id as unknown as AnyNodeId, { seed } as never)
}

export const lawnParametrics: ParametricDescriptor<LawnNode> = {
  groups: [
    {
      label: 'Grass',
      fields: [
        {
          key: 'height',
          label: 'Height',
          kind: 'number',
          unit: 'm',
          min: LAWN_LIMITS.minHeight,
          max: LAWN_LIMITS.maxHeight,
          step: 0.01,
        },
        {
          key: 'bladeWidth',
          label: 'Blade width',
          kind: 'number',
          unit: 'm',
          min: LAWN_LIMITS.minBladeWidth,
          max: LAWN_LIMITS.maxBladeWidth,
          step: 0.001,
        },
        {
          key: 'density',
          label: 'Blades per square meter',
          kind: 'number',
          min: LAWN_LIMITS.minDensity,
          max: LAWN_LIMITS.maxDensity,
          step: 1,
        },
        {
          key: 'roughness',
          label: 'Roughness',
          kind: 'number',
          min: 0,
          max: 1,
          step: 0.05,
        },
        {
          key: 'color',
          label: 'Grass color',
          kind: 'color',
        },
        {
          key: 'edgeFade',
          label: 'Soft edge',
          kind: 'number',
          unit: 'm',
          min: 0,
          max: LAWN_LIMITS.maxEdgeFade,
          step: 0.01,
        },
        {
          key: 'wind',
          label: 'Wind',
          kind: 'number',
          min: 0,
          max: 1,
          step: 0.05,
        },
        {
          key: 'seed',
          label: 'Seed',
          kind: 'number',
          min: -2147483648,
          max: 2147483647,
          step: 1,
        },
      ],
    },
    {
      label: 'Flowers',
      fields: [
        { key: 'season', kind: 'enum', options: ['spring', 'summer', 'autumn', 'winter'] },
        {
          key: 'flowerDensity',
          label: 'Flower heads per square meter',
          kind: 'number',
          min: 0,
          max: LAWN_LIMITS.maxFlowerDensity,
          step: 0.1,
        },
      ],
    },
  ],
  trailingSection: () => import('./lawn-parameters'),
}

export const hedgeParametrics: ParametricDescriptor<HedgeNode> = {
  groups: [
    {
      label: 'Shape',
      fields: [
        {
          key: 'height',
          kind: 'number',
          unit: 'm',
          min: HEDGE_LIMITS.minHeight,
          max: HEDGE_LIMITS.maxHeight,
          step: 0.05,
        },
        {
          key: 'width',
          kind: 'number',
          unit: 'm',
          min: HEDGE_LIMITS.minWidth,
          max: HEDGE_LIMITS.maxWidth,
          step: 0.05,
        },
        { key: 'clip', kind: 'number', min: 0, max: 1, step: 0.05 },
        { key: 'curve', label: 'Curved line', kind: 'boolean' },
        {
          key: 'closed',
          label: 'Closed ring',
          kind: 'boolean',
          visibleIf: (n) => n.path.length > 2,
        },
        { key: 'seed', kind: 'number', min: 0, max: 9999, step: 1 },
      ],
    },
    {
      label: 'Foliage',
      fields: [
        {
          key: 'leafSize',
          label: 'Leaf size',
          kind: 'number',
          unit: 'm',
          min: HEDGE_LIMITS.minLeafSize,
          max: HEDGE_LIMITS.maxLeafSize,
          step: 0.01,
        },
        { key: 'leafColor', label: 'Leaf color', kind: 'color' },
      ],
    },
  ],
  trailingSection: () => import('./hedge-parameters'),
  actions: [{ label: 'Randomize', onClick: randomize }],
}

export const plantingParametrics: ParametricDescriptor<PlantingNode> = {
  groups: [
    {
      label: 'Layout',
      fields: [
        {
          key: 'pattern',
          kind: 'enum',
          options: ['drifts', 'mixed', 'rows'],
          display: 'segmented',
        },
        { key: 'seed', kind: 'number', min: -2147483648, max: 2147483647, step: 1 },
      ],
    },
    {
      label: 'Ground',
      fields: [
        { key: 'ground', kind: 'enum', options: ['soil', 'mulch', 'none'], display: 'segmented' },
        { key: 'edging', kind: 'enum', options: ['none', 'steel', 'stone'], display: 'segmented' },
      ],
    },
  ],
  trailingSection: () => import('./planting-parameters'),
  actions: [{ label: 'Randomize', onClick: randomize }],
}

export const rockParametrics: ParametricDescriptor<RockNode> = {
  groups: [
    {
      label: 'Shape',
      fields: [
        {
          key: 'rockType',
          label: 'Rock type',
          kind: 'enum',
          options: ['boulder', 'fjord', 'granite', 'volcanic', 'river', 'stacked', 'stepping'],
        },
        {
          key: 'height',
          kind: 'number',
          unit: 'm',
          min: ROCK_LIMITS.minHeight,
          max: ROCK_LIMITS.maxHeight,
          step: 0.01,
        },
        { key: 'seed', kind: 'number', min: 0, max: 9999, step: 1 },
        {
          key: 'form',
          kind: 'enum',
          options: ['faceted', 'weathered'],
          display: 'segmented',
        },
      ],
    },
    {
      label: 'Stone',
      fields: [
        {
          key: 'weathering',
          kind: 'number',
          min: 0,
          max: 1,
          step: 0.05,
        },
        {
          key: 'moss',
          kind: 'number',
          min: 0,
          max: 1,
          step: 0.05,
        },
        { key: 'strata', kind: 'boolean' },
        { key: 'lichen', kind: 'number', min: 0, max: 1, step: 0.05 },
      ],
    },
  ],
  actions: [{ label: 'Randomize', onClick: randomize }],
}
