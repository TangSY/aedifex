import type { GardenKind } from '@aedifex/core/schema/nature'
import hedge from '../assets/garden-hedge.webp'
import lawn from '../assets/garden-lawn.webp'
import planting from '../assets/garden-planting.webp'
import rock from '../assets/garden-rock.webp'

export const gardenCatalog = {
  'trees:lawn': {
    label: 'Lawn',
    image: lawn.src,
    description: 'Draw a terrain-following lawn or brush its coverage.',
  },
  'trees:hedge': {
    label: 'Hedge',
    image: hedge.src,
    description: 'Draw a hedge along a straight or curved line.',
  },
  'trees:planting': {
    label: 'Planting bed',
    image: planting.src,
    description: 'Draw a bed of layered plants, soil and edging.',
  },
  'trees:rock': {
    label: 'Rock',
    image: rock.src,
    description: 'Place a seeded natural rock on the ground.',
  },
} satisfies Record<GardenKind, { label: string; image: string; description: string }>
