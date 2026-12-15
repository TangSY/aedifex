import { afterEach, beforeEach, expect, test } from 'bun:test'
import {
  type AnyNode,
  BuildingNode,
  ColumnNode,
  LevelNode,
  StructuralGridNode,
  WallNode,
} from '../../schema'
import { planSceneNodeChanges } from '../../store/actions/node-actions'
import useScene from '../../store/use-scene'
import {
  canLinkStructure,
  planColumnBinding,
  planStructureSpan,
  structureLink,
  unlinkStructure,
} from './bindings'
import { type NodeChange, structureChangeBatch } from './shared'

const building = BuildingNode.parse({ children: ['level_base', 'level_middle', 'level_top'] })
const wall = WallNode.parse({
  parentId: 'level_base',
  start: [0, 0],
  end: [5, 0],
  height: 2.3,
  metadata: { note: 'original' },
})
const grid = StructuralGridNode.parse({ parentId: 'level_base', start: [2, 0], end: [2, 8] })
const cross = StructuralGridNode.parse({
  parentId: 'level_top',
  start: [0, 3],
  end: [8, 3],
  label: 'A',
})
const column = ColumnNode.parse({ parentId: 'level_top', position: [2.1, 0.4, 3] })
const baseColumn = ColumnNode.parse({ parentId: 'level_base', position: [2, 1, 6] })
const levels = building.children.map((id, level) =>
  LevelNode.parse({
    id,
    parentId: building.id,
    level,
    children: [wall, grid, cross, column, baseColumn]
      .filter((n) => n.parentId === id)
      .map((n) => n.id),
  }),
)
const scene = () => useScene.getState()
const apply = (changes: NodeChange[]) => scene().applyNodeChanges(structureChangeBatch(changes))
const getColumn = () => scene().nodes[column.id] as ColumnNode
const walls = () => Object.values(scene().nodes).filter((n): n is WallNode => n.type === 'wall')
beforeEach(() => {
  const nodes: AnyNode[] = [building, ...levels, wall, grid, cross, column, baseColumn]
  useScene.setState({
    nodes: Object.fromEntries(nodes.map((n) => [n.id, n])),
    rootNodeIds: [building.id],
    collections: {},
    dirtyNodes: new Set(),
    readOnly: false,
  })
  useScene.temporal.getState().resume()
  useScene.temporal.getState().clear()
})
afterEach(() => {
  scene().unloadScene()
  useScene.temporal.getState().clear()
})

test('one undo restores a custom height and removes only the new storey walls', () => {
  apply(planStructureSpan(scene().nodes, { id: wall.id, topId: 'level_top' }))
  expect(walls()).toHaveLength(3)
  expect(walls().every((n) => n.height === undefined && structureLink(n))).toBe(true)
  expect(useScene.temporal.getState().pastStates).toHaveLength(1)
  useScene.temporal.getState().undo()
  expect(walls()).toEqual([wall])
  useScene.temporal.getState().redo()
  expect(walls()).toHaveLength(3)
  const upper = walls().find((n) => n.parentId === 'level_top')!
  expect((scene().nodes.level_top as LevelNode).children).toContain(upper.id)
  scene().updateNode(upper.id, { start: [1, 1], end: [6, 1], thickness: 0.21 })
  for (const n of walls()) expect(n).toMatchObject({ start: [1, 1], end: [6, 1], thickness: 0.21 })
  apply(unlinkStructure(scene().nodes, upper))
  expect(walls().every((n) => !structureLink(n))).toBe(true)
  expect(scene().nodes[wall.id]?.metadata).toEqual({ note: 'original' })
  scene().updateNode(upper.id, { thickness: 0.35 })
  expect((scene().nodes[wall.id] as WallNode).thickness).toBe(0.21)
})

test('a copied slice and a deleted middle storey cannot drive the original wall', () => {
  apply(planStructureSpan(scene().nodes, { id: wall.id, topId: 'level_top' }))
  const copy = WallNode.parse({ ...scene().nodes[wall.id], id: undefined })
  expect(structureLink(copy)).toBeNull()
  expect(canLinkStructure(copy)).toBe(true)
  scene().deleteNode('level_middle')
  expect(walls()).toHaveLength(2)
  expect(walls().every((n) => !structureLink(n))).toBe(true)
})

test('legacy metadata, unsupported wall tops, other buildings and duplicates are preserved', () => {
  for (const metadata of [null, 123, 'note', ['legacy']])
    expect(canLinkStructure({ ...wall, metadata })).toBe(false)
  expect(canLinkStructure({ ...wall, endHeightOffset: 1 })).toBe(false)
  const foreign = LevelNode.parse({ level: 3, parentId: 'building_other' })
  const duplicate = WallNode.parse({
    ...wall,
    id: undefined,
    start: wall.end,
    end: wall.start,
    parentId: 'level_middle',
  })
  const nodes = { ...scene().nodes, [foreign.id]: foreign, [duplicate.id]: duplicate }
  for (const topId of ['level_base', 'level_top', foreign.id])
    expect(planStructureSpan(nodes, { id: wall.id, topId })).toEqual([])
  expect(planColumnBinding(nodes, { id: column.id, axes: [grid.id] })).toEqual([])
  expect(planStructureSpan(scene().nodes, { id: wall.id, topId: 'level_top' })[1]).toMatchObject({
    node: { children: [], parentId: 'level_middle' },
  })
})

function bindColumns() {
  apply(planStructureSpan(scene().nodes, { id: grid.id }))
  const axis = Object.values(scene().nodes).find(
    (n): n is StructuralGridNode =>
      n.type === 'structural-grid' && n.parentId === 'level_top' && n.id !== cross.id,
  )!
  apply(planColumnBinding(scene().nodes, { id: column.id, axes: [axis.id, cross.id] }))
  apply(planColumnBinding(scene().nodes, { id: baseColumn.id, axes: [grid.id] }))
  expect(getColumn().position).toEqual([2, 0.4, 3])
  return axis
}
test('shared axes resolve intersections and single-axis stations after JSON reload and undo together', () => {
  const axis = bindColumns()
  useScene.setState({ nodes: JSON.parse(JSON.stringify(scene().nodes)), dirtyNodes: new Set() })
  useScene.temporal.getState().clear()
  const update = [
    { id: grid.id, data: { start: [4, 0], end: [4, 8] } as Partial<StructuralGridNode> },
  ]
  const plan = planSceneNodeChanges(scene(), { update })
  expect(plan.dirtyIds).toContain(column.id)
  expect(plan.dirtyIds).toContain(axis.id)
  scene().applyNodeChanges({ update })
  expect(getColumn().position).toEqual([4, 0.4, 3])
  expect((scene().nodes[baseColumn.id] as ColumnNode).position).toEqual([4, 1, 6])
  expect(useScene.temporal.getState().pastStates).toHaveLength(1)
  useScene.temporal.getState().undo()
  expect(getColumn().position).toEqual([2, 0.4, 3])
  useScene.temporal.getState().redo()
  expect(getColumn().position).toEqual([4, 0.4, 3])
})

test('deleting an axis, losing an intersection or manually moving a column freezes geometry', () => {
  const axis = bindColumns()
  scene().updateNode(cross.id, { start: [5, 0], end: [5, 6] })
  expect(structureLink(getColumn())).toBeNull()
  expect(getColumn().position).toEqual([2, 0.4, 3])
  useScene.temporal.getState().undo()
  scene().updateNode(column.id, { position: [6, 0.4, 2] })
  expect(structureLink(getColumn())).toBeNull()
  useScene.temporal.getState().undo()
  scene().deleteNode(axis.id)
  expect(structureLink(getColumn())).toBeNull()
  expect(getColumn().position).toEqual([2, 0.4, 3])
})
