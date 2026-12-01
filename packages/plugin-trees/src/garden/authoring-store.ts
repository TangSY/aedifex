import type { GardenKind, LawnFlower, LawnStroke, PlantingPoint } from '@aedifex/core/schema/nature'
import { create } from 'zustand'

export const lawnBrushChoices = [
  { value: 'bare', label: 'Bare ground' },
  { value: 'grass', label: 'Restore grass' },
  { value: 'taller', label: 'Taller grass' },
  { value: 'shorter', label: 'Shorter grass' },
  { value: 'more-flowers', label: 'More flowers' },
  { value: 'fewer-flowers', label: 'Fewer flowers' },
] as const satisfies readonly { value: LawnStroke['effect']; label: string }[]

export const useGardenAuthoring = create<{
  kind: GardenKind | null
  siteId: string | null
  points: PlantingPoint[]
  message: string | null
  mode: 'draw' | 'brush'
  effect: LawnStroke['effect']
  radius: number
  strength: number
  flower: LawnFlower['species'] | 'existing'
}>()(() => ({
  kind: null,
  siteId: null,
  points: [],
  message: null,
  mode: 'draw',
  effect: 'bare',
  radius: 0.5,
  strength: 1,
  flower: 'existing',
}))
