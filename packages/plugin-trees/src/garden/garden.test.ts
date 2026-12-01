import { describe, expect, test } from 'bun:test'
import {
  BuildingNode,
  FLAT_GROUND_Y,
  LevelNode,
  type SceneSnapshot,
  SiteNode,
  SlabNode,
} from '@aedifex/core'
import {
  GardenNode,
  HedgeNode,
  LawnNode,
  PlantingNode,
  RockNode,
  TreeNode,
} from '@aedifex/core/schema/nature'
import { type Mesh, MeshStandardMaterial } from 'three'
import { treesSitePlanContributor } from './floorplan'
import { hedgeLine } from './hedge-line'
import { retainedLawn } from './lawn-scene'
import { sampleLawnStrokes } from './lawn-strokes'
import { rockFootprintAt } from './placement'
import { buildRockGeometry } from './portable-geometry'

const rectangle = (width: number): [number, number][] => [
  [0, 0],
  [width, 0],
  [width, width],
  [0, width],
]

describe('garden nodes', () => {
  test('validates site geometry while preserving the existing tree schema', () => {
    expect(TreeNode.parse({ id: 'tree_saved', preset: 'pine' })).toMatchObject({
      id: 'tree_saved',
      type: 'trees:tree',
      preset: 'pine',
      height: 7,
    })
    expect(
      LawnNode.safeParse({
        outline: [
          [0, 0],
          [4, 4],
          [0, 4],
          [4, 0],
        ],
      }).success,
    ).toBe(false)
    expect(
      HedgeNode.safeParse({
        closed: true,
        path: [
          [0, 0],
          [4, 0],
        ],
      }).success,
    ).toBe(false)
    expect(PlantingNode.safeParse({ outline: rectangle(3), area: 9 }).success).toBe(false)
    expect(
      RockNode.safeParse({
        polygon: [
          [0, 0],
          [4, 0],
          [4, 0],
          [0, 4],
        ],
      }).success,
    ).toBe(false)
    expect(
      GardenNode.parse({ type: 'trees:rock', polygon: rockFootprintAt([5, 10]) }).id,
    ).toStartWith('trees-rock_')
  })

  test('a transformed grade slab excludes grass and leaves the rest of the lot', () => {
    const lawnId = 'trees-lawn_test'
    const slab = SlabNode.parse({ id: 'slab_test', parentId: 'level_test', polygon: rectangle(2) })
    const level = LevelNode.parse({
      id: 'level_test',
      parentId: 'building_test',
      children: [slab.id],
    })
    const building = BuildingNode.parse({
      id: 'building_test',
      parentId: 'site_test',
      position: [3, 0, 2],
      children: [level.id],
    })
    const site = SiteNode.parse({
      id: 'site_test',
      polygon: { type: 'polygon', points: rectangle(8) },
      children: [building.id, lawnId],
    })
    const lawn = LawnNode.parse({ id: lawnId, parentId: site.id, outline: rectangle(10) })
    const nodes = Object.fromEntries([site, building, level, slab].map((node) => [node.id, node]))
    const result = retainedLawn(lawn, nodes)
    expect(result.requestedAreaM2).toBe(100)
    expect(result.retainedAreaM2).toBeCloseTo(60)
    expect(result.exclusions.map(({ category }) => category)).toEqual(['property', 'building'])
  })

  test('hedge widths leave explicit openings and brush effects apply in order', () => {
    const hedge = HedgeNode.parse({
      path: [
        [0, 0],
        [8, 0],
      ],
      gaps: [{ at: 4, width: 2 }],
    })
    const line = hedgeLine(hedge)
    expect(line.runs.map(({ from, to }) => [from, to])).toEqual([
      [0, 3],
      [5, 8],
    ])
    const strokes = [
      { points: [[0, 0] as [number, number]], radiusM: 1, strength: 1, effect: 'bare' as const },
    ]
    expect(sampleLawnStrokes(strokes, 0, 0).coverage).toBe(0)
    expect(
      sampleLawnStrokes([...strokes, { ...strokes[0]!, effect: 'grass' }], 0, 0).coverage,
    ).toBe(1)
  })

  test('site-plan drawings respect project plugin installation', () => {
    const site = SiteNode.parse({ id: 'site_test', children: ['trees-rock_test'] })
    const rock = RockNode.parse({
      id: 'trees-rock_test',
      parentId: site.id,
      polygon: rockFootprintAt([0, 0]),
    })
    const scene = {
      nodes: { [site.id]: site, [rock.id]: rock },
      rootNodeIds: [site.id],
      collections: {},
      materials: {},
      installedPlugins: ['aedifex:trees'],
      hasExplicitPluginInstallState: true,
    } as unknown as SceneSnapshot
    expect(treesSitePlanContributor(scene)?.primitives).toHaveLength(1)
    expect(treesSitePlanContributor({ ...scene, installedPlugins: [] })).toBeNull()
  })

  test('exports a grounded rock with a portable vertex-colored material', () => {
    const site = SiteNode.parse({ id: 'site_test' })
    const rock = RockNode.parse({ parentId: site.id, polygon: rockFootprintAt([0, 0]), height: 2 })
    const root = buildRockGeometry(rock, {
      resolve: () => undefined,
      parent: site,
      siblings: [],
      children: [],
      sceneNodes: { [site.id]: site },
    })
    const mesh = root.children[0] as Mesh
    expect(mesh.material).toBeInstanceOf(MeshStandardMaterial)
    expect(mesh.geometry.getAttribute('color').count).toBe(
      mesh.geometry.getAttribute('position').count,
    )
    mesh.geometry.computeBoundingBox()
    expect(mesh.geometry.boundingBox?.max.y).toBeCloseTo(FLAT_GROUND_Y + rock.height)
    mesh.geometry.dispose()
    if (mesh.material instanceof MeshStandardMaterial) mesh.material.dispose()
  })
})
