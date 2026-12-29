import { expect, test } from 'bun:test'
import { type AnyNodeId, DownspoutNode, GutterNode, RoofNode, RoofSegmentNode } from '@aedifex/core'
import { buildDownspoutGeometry } from '../downspout/geometry'
import { rainwaterStrapLayout } from '../shared/rainwater-straps'
import { buildGutterFloorplan } from './floorplan'
import { buildGutterGeometry } from './geometry'

test('short runs retain their pitch in plan and the two end margins in the mesh', () => {
  const run = { length: 2, spacing: 0.6 }
  expect(rainwaterStrapLayout({ ...run, alignment: 'centered' })).toEqual({ count: 3, stride: 0.6 })
  expect(rainwaterStrapLayout({ ...run, alignment: 'ends' })).toEqual({ count: 4, stride: 2 / 3 })
  expect(rainwaterStrapLayout({ ...run, alignment: 'ends', length: 0.3 })).toEqual({
    count: 1,
    stride: 0,
  })
})

test('plan ticks still span the whole gutter at reduced density', () => {
  const roof = RoofNode.parse({})
  const segment = RoofSegmentNode.parse({ parentId: roof.id })
  const plan = buildGutterFloorplan(GutterNode.parse({ length: 4000 }), {
    parent: segment,
    siblings: [],
    children: [],
    resolve: <N>(id: AnyNodeId) => (id === roof.id ? (roof as N) : undefined),
  })
  if (plan?.kind !== 'group') throw new Error('Missing gutter plan')
  const ticks = plan.children.flatMap((part) =>
    part.kind === 'line' && part.opacity === 0.6 ? [part.x1] : [],
  )
  expect(ticks).toHaveLength(1000)
  expect(ticks[0]).toBe(-1998)
  expect(ticks.at(-1)).toBe(1998)
})

test('long rainwater runs keep their first and last fasteners in the mesh', () => {
  const length = 4000
  const gutter = GutterNode.parse({ length, endCapLeft: false, endCapRight: false })
  const pipe = DownspoutNode.parse({ length, terminal: 'straight', shape: 'rect' })
  for (const [mesh, bare, axis] of [
    [buildGutterGeometry(gutter), buildGutterGeometry({ ...gutter, hangerStyle: 'none' }), 'getX'],
    [buildDownspoutGeometry(pipe), buildDownspoutGeometry({ ...pipe, strapStyle: 'none' }), 'getY'],
  ] as const) {
    try {
      const vertices = mesh.getAttribute('position')
      const start = bare.getAttribute('position').count
      expect(vertices.count - start).toBe(1000 * 36)
      const span = Math.abs(vertices[axis](start) - vertices[axis](vertices.count - 1))
      expect(span).toBeGreaterThan(length - 2)
      expect(span).toBeLessThan(length)
    } finally {
      mesh.dispose()
      bare.dispose()
    }
  }
})
