import { expect, test } from 'bun:test'
import { authorScenePayload } from '../agent-tools/author-scene'
import { reconcileSceneStructure } from '../lib/structure-reconcile'
import { type AnyNode, generateId, SlabNode, WallNode, ZoneNode } from '../schema'
import { building, level, ROOM, scene } from './__fixtures__/verify-scene-cases'
import { AGENT_OPERATIONS, applySceneChanges, authorScene } from './index'

const reconcile = (nodes: Record<string, AnyNode>, previousNodes?: Record<string, AnyNode>) =>
  reconcileSceneStructure({ nodes, previousNodes, mintId: (kind) => generateId(kind) })
    .nodes as Record<string, AnyNode>

const issues = (nodes: Record<string, AnyNode>) =>
  (
    AGENT_OPERATIONS.verify_scene(nodes, {}, { activeLevelId: null }).result as {
      issues: { type: string; zoneId?: string }[]
    }
  ).issues

// The life of a room as the editor and both agent surfaces run it: the reconciler derives the room
// from its walls, and marks it open when a wall goes. verify_scene reads that, as check_rooms did.
test('a room the reconciler derived, then opened when a wall went, is reported not enclosed', () => {
  const walls = ROOM.map((start, i) =>
    WallNode.parse({
      id: `wall_life_${i}`,
      parentId: 'level_0',
      start,
      end: ROOM[(i + 1) % ROOM.length],
      height: 2.5,
    }),
  )
  const built = reconcile(scene(building(), level('level_0', 0), ...walls).nodes as never)
  const room = Object.values(built).find((node) => node.type === 'zone')
  expect(room).toMatchObject({ spaceRole: 'room', autoFromWalls: true })
  expect(issues(built).map((issue) => issue.type)).not.toContain('room_not_enclosed')

  const { wall_life_2: _gone, ...rest } = built
  const level0 = rest.level_0 as AnyNode & { children: string[] }
  const opened = reconcile(
    { ...rest, level_0: { ...level0, children: level0.children.filter((id) => id !== _gone!.id) } },
    built,
  )
  expect(opened[room!.id]).toMatchObject({ enclosureStatus: 'open' })
  expect(issues(opened)).toContainEqual(
    expect.objectContaining({ type: 'room_not_enclosed', zoneId: room!.id }),
  )
})

const levelId = 'level_0'
const floors = (...nodes: AnyNode[]) =>
  scene(building(), level(levelId, 0), ...nodes).nodes as Record<string, AnyNode>
const slab = (id: string, data: Partial<SlabNode> = {}) =>
  SlabNode.parse({
    id,
    parentId: levelId,
    polygon: ROOM,
    ...data,
  })
const overlapIssues = (...nodes: AnyNode[]) =>
  issues(floors(...nodes)).filter((issue) => issue.type === 'slab_floor_overlap')
const center: SlabNode['polygon'] = [
  [1, 1],
  [3, 1],
  [3, 2],
  [1, 2],
]

test('same-height floors count only actual shared construction, once per pair', () => {
  const drawn = slab('slab_drawn', { holes: [center] })
  const plate = slab('slab_base', { plateRole: 'base', boundary: 'auto' })
  expect(overlapIssues(drawn, plate)).toMatchObject([{ area: 10, severity: 'warning', levelId }])
  expect(overlapIssues(drawn, slab('slab_manual'))).toHaveLength(1)
  expect(overlapIssues(plate, slab('slab_second', { boundary: 'auto' }))).toEqual([])
  for (const data of [
    { visible: false },
    { elevation: 0.2 },
    { recessed: true },
    { polygon: center },
    {
      polygon: [
        [0, 0],
        [0.05, 0],
        [0.05, 0.05],
        [0, 0.05],
      ] as SlabNode['polygon'],
    },
  ]) {
    expect(overlapIssues(drawn, slab('slab_other', data))).toEqual([])
  }
  expect(
    overlapIssues(drawn, level('level_1', 1), slab('slab_upstairs', { parentId: 'level_1' })),
  ).toEqual([])
})

test('a disabled floor with an unlinked slab is informational, an intentional link is silent', () => {
  const drawn = slab('slab_drawn')
  const replacements = (floor: object) =>
    issues(
      floors(
        drawn,
        ZoneNode.parse({
          id: 'zone_off',
          name: 'Study',
          parentId: levelId,
          spaceRole: 'room',
          hasFloor: false,
          polygon: ROOM,
          floor,
        }),
      ),
    ).filter((issue) => issue.type === 'room_floor_replaced')
  expect(replacements({})).toMatchObject([{ severity: 'info', nodeIds: ['zone_off', drawn.id] }])
  expect(replacements({ sourceSlabId: drawn.id })).toEqual([])
  expect(replacements({ support: 'open' })).toEqual([])
  expect(replacements({ elevation: 0.2 })).toEqual([])
})

test('create_room warns only about its own reconciled floor', () => {
  const nodes = floors()
  const created = AGENT_OPERATIONS.create_room(
    nodes,
    { name: 'Studio', polygon: ROOM },
    { activeLevelId: levelId },
  )
  const derived = reconcile(applySceneChanges(nodes, created.changes))
  const plate = Object.values(derived).find((node): node is SlabNode => node.type === 'slab')!
  expect(created.afterReconcile!(derived).result).not.toHaveProperty('warnings')
  const drawn = slab('slab_overlay', { polygon: center, elevation: plate.elevation })
  const unrelated = slab('slab_above', { elevation: 1 })
  const read = created.afterReconcile!(
    applySceneChanges(derived, {
      create: [drawn, unrelated, slab('slab_above2', { elevation: 1 })].map((node) => ({
        node,
        parentId: levelId,
      })),
    }),
  )
  expect(read.result).toMatchObject({
    warnings: [{ type: 'slab_floor_overlap', nodeIds: [plate.id, drawn.id] }],
  })
})

test('author_scene names the source slab in the report and keeps existing warnings', () => {
  const payload = authorScenePayload.parse({
    levels: [
      {
        name: 'Ground',
        walls: [],
        slabs: [
          { polygon: ROOM, thickness: 0.01, top: 0 },
          { polygon: center, thickness: 0.2, top: 0 },
        ],
      },
    ],
  })
  const { result } = authorScene(floors(), { payload, compiled: {} }, { activeLevelId: levelId })
  expect(result.warnings.map((w) => w.code)).toContain('thin_slab')
  expect(result.warnings).toContainEqual(
    expect.objectContaining({ code: 'slab_floor_overlap', id: 'slab/0/0' }),
  )
})
