import { expect, test } from 'bun:test'
import { type AnyNode, BuildingNode, LevelNode, WallNode } from '../schema'
import { findBuildingAncestorId, findLevelAncestorId, resolveLevelId } from './node-ancestry'

test('finds each ancestor and terminates on a cyclic or missing parent', () => {
  const building = BuildingNode.parse({})
  const level = LevelNode.parse({ parentId: building.id })
  const wall = WallNode.parse({ parentId: level.id, start: [0, 0], end: [1, 0] })
  const nodes = Object.fromEntries(
    [building, level, wall].map((node) => [node.id, node]),
  ) as Record<string, AnyNode>
  expect(findLevelAncestorId(wall.id, nodes)).toBe(level.id)
  expect(findBuildingAncestorId(wall.id, nodes)).toBe(building.id)
  expect(findBuildingAncestorId(building.id, nodes)).toBe(building.id)
  expect(
    findBuildingAncestorId(wall.id, { ...nodes, [level.id]: { ...level, parentId: wall.id } }),
  ).toBeNull()
  expect(
    findLevelAncestorId(wall.id, { ...nodes, [wall.id]: { ...wall, parentId: 'level_missing' } }),
  ).toBeNull()
})

test('level lookup treats a cycle as an orphan without truncating deep valid paths', () => {
  const level = LevelNode.parse({})
  const nodes: Record<string, AnyNode> = { [level.id]: level }
  let parentId: string = level.id
  for (let i = 0; i < 24; i++) {
    const wall = WallNode.parse({ parentId, start: [0, 0], end: [1, 0] })
    nodes[wall.id] = wall
    parentId = wall.id
  }
  const last = nodes[parentId]!
  expect(resolveLevelId(last, nodes)).toBe(level.id)
  const first = Object.values(nodes).find((node) => node.parentId === level.id)!
  first.parentId = last.id
  expect(resolveLevelId(last, nodes)).toBe('default')
})
