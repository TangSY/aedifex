import { expect, test } from 'bun:test'
import { type AnyNode, ItemNode, LevelNode } from '../schema'
import { itemHosts, itemLevelPose } from './item-space'
import { sceneViewBounds } from './scene-view'

function piece(parentId: string) {
  return ItemNode.parse({
    parentId,
    position: [1, 0, 0],
    asset: {
      id: 'box',
      name: 'Box',
      category: 'decor',
      src: '/box.glb',
      thumbnail: '/box.png',
      dimensions: [1, 1, 1],
    },
  })
}

test('cyclic hosts cannot establish an item frame for layout or a targeted view', () => {
  const a = piece('level_missing')
  const b = piece(a.id)
  for (const parent of [a, b]) {
    let reads = 0
    const cyclic = {
      ...a,
      get parentId() {
        if (++reads > 50) throw new Error('Too many host lookups')
        return parent.id
      },
    }
    const nodes = { [a.id]: cyclic, [b.id]: b }
    const map = new Map<string, AnyNode>(Object.entries(nodes))
    expect(itemLevelPose(cyclic, map)).toBeNull()
    expect(itemHosts(cyclic, map).size).toBe(0)
    expect(() => sceneViewBounds(nodes, a.id)).toThrow(/holds nothing built/)
  }
})

test('nested host rotations still compose from the floor to the target', () => {
  const level = LevelNode.parse({})
  const base = piece(level.id)
  base.rotation[1] = Math.PI / 2
  const middle = piece(base.id)
  const top = piece(middle.id)
  const nodes = { [level.id]: level, [base.id]: base, [middle.id]: middle, [top.id]: top }
  const box = sceneViewBounds(nodes, top.id)
  expect(box.min[0]).toBeCloseTo(0.5)
  expect(box.min[2]).toBeCloseTo(-2.5)
})
