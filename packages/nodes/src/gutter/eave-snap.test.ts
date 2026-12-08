import { describe, expect, spyOn, test } from 'bun:test'
import { RoofSegmentNode, useScene } from '@aedifex/core'
import {
  computeGutterEaveY,
  resolveGutterEaveSnap,
  validateAddRoofAccessory,
} from '../../../editor/src/components/ai/mutation/validate-structure'
import { computeEaveY, EAVE_TUCK_INWARD, EAVE_TUCK_UP, resolveEaveSnap } from './eave-snap'

describe('resolveEaveSnap', () => {
  test('snaps a mansard roof to all four canonical eaves', () => {
    const segment = RoofSegmentNode.parse({ roofType: 'mansard', width: 8, depth: 6 })

    expect(resolveEaveSnap(segment, 3.5, 0).side).toBe('+X')
    expect(resolveEaveSnap(segment, -3.5, 0).side).toBe('-X')
    expect(resolveEaveSnap(segment, 0, 2.5).side).toBe('+Z')
    expect(resolveEaveSnap(segment, 0, -2.5).side).toBe('-Z')
  })

  test('keeps gable snapping on its two eave sides', () => {
    const segment = RoofSegmentNode.parse({ roofType: 'gable', width: 8, depth: 6 })

    expect(resolveEaveSnap(segment, 3.5, 0.1).side).toBe('+Z')
    expect(resolveEaveSnap(segment, -3.5, -0.1).side).toBe('-Z')
  })
})

describe('AI gutter placement matches manual eave snapping', () => {
  // Varied per-roof-type segment params so the formulas are exercised beyond
  // the schema defaults (different width/depth/wallHeight/overhang/pitch).
  const SEGMENT_PRESETS = [
    ['gable', { roofType: 'gable', width: 8, depth: 6, wallHeight: 0.5, overhang: 0.3, pitch: 40 }],
    ['shed', { roofType: 'shed', width: 6, depth: 4, wallHeight: 2.8, overhang: 0.45, pitch: 15 }],
    ['hip', { roofType: 'hip', width: 8, depth: 6, wallHeight: 2.5, overhang: 0.3, pitch: 35 }],
    ['flat', { roofType: 'flat', width: 10, depth: 7, wallHeight: 3.0, overhang: 0.2, pitch: 0 }],
    [
      'dutch',
      { roofType: 'dutch', width: 9, depth: 5, wallHeight: 2.6, overhang: 0.35, pitch: 30 },
    ],
    [
      'gambrel',
      { roofType: 'gambrel', width: 7, depth: 6, wallHeight: 2.4, overhang: 0.25, pitch: 50 },
    ],
    [
      'mansard',
      { roofType: 'mansard', width: 8, depth: 8, wallHeight: 2.7, overhang: 0.4, pitch: 60 },
    ],
  ] as const

  // Cursor hits covering all four quadrants, both dominant axes (drives the
  // hip/flat/dutch 4-way picker through ±X and ±Z), an on-axis edge hit and
  // a near-center hit.
  const CURSOR_HITS: Array<[number, number]> = [
    [1.5, 2.4], // +X/+Z quadrant, Z-dominant → +Z eave
    [-2.2, -2.6], // -X/-Z quadrant, Z-dominant → -Z eave
    [3.9, 0.6], // +X dominant → +X eave on 4-way roofs
    [-3.8, -0.4], // -X dominant → -X eave on 4-way roofs
    [0, 2.9], // on-axis +Z edge
    [0.01, -0.02], // near-center (sign tie-breaking)
  ]

  const CASES = SEGMENT_PRESETS.flatMap(([roofType, preset]) =>
    CURSOR_HITS.map(([x, z]) => [roofType, x, z, preset] as const),
  )

  test.each(CASES)(
    'roofType=%s cursor=(%f, %f): mirror snap === real resolveEaveSnap',
    (_roofType, x, z, preset) => {
      const seg = RoofSegmentNode.parse(preset)
      const real = resolveEaveSnap(seg, x, z)
      const mirrored = resolveGutterEaveSnap(seg, x, z)
      expect(mirrored.eaveX).toBeCloseTo(real.eaveX, 12)
      expect(mirrored.eaveY).toBeCloseTo(real.eaveY, 12)
      expect(mirrored.eaveZ).toBeCloseTo(real.eaveZ, 12)
      expect(mirrored.rotation).toBeCloseTo(real.rotation, 12)
    },
  )

  test.each(CASES)(
    'roofType=%s cursor=(%f, %f): validator gutter output === real snap pose',
    (_roofType, x, z, preset) => {
      const seg = RoofSegmentNode.parse(preset)
      const real = resolveEaveSnap(seg, x, z)
      const scene = spyOn(useScene, 'getState').mockReturnValue({
        ...useScene.getInitialState(),
        nodes: { [seg.id]: seg },
      })
      try {
        const result = validateAddRoofAccessory({
          tool: 'add_roof_accessory',
          kind: 'gutter',
          roofSegmentId: seg.id,
          position: [x, 0, z],
        })
        expect(result.status).toBe('valid')
        expect(result.position[0]).toBeCloseTo(real.eaveX, 12)
        expect(result.position[1]).toBeCloseTo(real.eaveY, 12)
        expect(result.position[2]).toBeCloseTo(real.eaveZ, 12)
        expect(result.rotation).toBeCloseTo(real.rotation, 12)
      } finally {
        scene.mockRestore()
      }
    },
  )

  test.each(SEGMENT_PRESETS)('roofType=%s: mirror eave-Y === real computeEaveY', (_t, preset) => {
    const seg = RoofSegmentNode.parse(preset)
    expect(computeGutterEaveY(seg)).toBeCloseTo(computeEaveY(seg), 12)
  })

  test('mirror tuck constants equal the real EAVE_TUCK_INWARD / EAVE_TUCK_UP', () => {
    // The mirror's constants are module-private, so recover them from its
    // observable output and pin them to the imported real constants.
    const seg = RoofSegmentNode.parse({
      roofType: 'gable',
      width: 8,
      depth: 6,
      wallHeight: 2.5,
      overhang: 0.3,
      pitch: 40,
    })
    const mirrorTuckUp = computeGutterEaveY(seg) - (2.5 - 0.3 * Math.tan((40 * Math.PI) / 180))
    expect(mirrorTuckUp).toBeCloseTo(EAVE_TUCK_UP, 12)
    const snap = resolveGutterEaveSnap(seg, 0, 2) // +Z eave: pin = halfD + overhang − tuck
    const mirrorTuckInward = 3 + 0.3 - snap.eaveZ
    expect(mirrorTuckInward).toBeCloseTo(EAVE_TUCK_INWARD, 12)
  })
})
