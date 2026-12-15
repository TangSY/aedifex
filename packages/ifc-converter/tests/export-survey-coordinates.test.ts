import { expect, test } from 'bun:test'
import { LevelNode, SlabNode } from '@aedifex/core'
import { buildIfcExport } from '../src/export'
import { cleanRing, orientRing, signedArea, type Vec2 } from '../src/export/ifc-model'
import { expectWellFormedStep } from './export-step-check'

const east = 500_000
const north = 6_000_000
const footprint: Vec2[] = [
  [east, north],
  [east + 0.01, north],
  [east + 0.01, north + 0.01],
  [east, north + 0.01],
]

test('exports a centimetre-scale slab far from the project origin as a swept solid', () => {
  const level = LevelNode.parse({ id: 'level_survey' })
  const slab = SlabNode.parse({ id: 'slab_survey', parentId: level.id, polygon: footprint })
  const { ifc, summary } = buildIfcExport({ nodes: { [level.id]: level, [slab.id]: slab } })
  expect(summary.skipped).toEqual([])
  expect(summary.elements.IFCSLAB).toBe(1)
  expect(ifc).toContain('IFCARBITRARYCLOSEDPROFILEDEF')
  expectWellFormedStep(ifc)
})

test('preserves the winding of concave boundaries and still rejects degenerate rings', () => {
  const notch: Vec2 = [east + 0.005, north + 0.005]
  const ring = [...footprint.slice(0, 3), notch, footprint[3]!]
  expect(cleanRing([...ring, ring[0]!])).toEqual(ring)
  expect(signedArea(ring)).toBeCloseTo(0.000075, 10)
  expect(signedArea(orientRing(ring, false))).toBeCloseTo(-0.000075, 10)
  expect(cleanRing([footprint[0]!, notch, footprint[2]!])).toEqual([])
  expect(signedArea([])).toBe(0)
  expect(signedArea(footprint.slice(0, 2))).toBe(0)
})
