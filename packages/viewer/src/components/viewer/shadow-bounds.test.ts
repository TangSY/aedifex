import { expect, test } from 'bun:test'
import { Box3, BoxGeometry, Group, Mesh } from 'three'
import { fitShadowBounds } from './shadow-bounds'

test('shadow fitting visits each nested mesh once and follows reparenting and live transforms', () => {
  const geometry = new BoxGeometry()
  const site = new Mesh(geometry)
  const building = new Group()
  const level = new Group()
  const wall = new Mesh(geometry)
  const opening = new Mesh(geometry)
  const detached = new Mesh(geometry)
  site.add(building)
  building.add(new Group().add(level))
  level.add(wall)
  wall.add(opening)
  building.position.x = 15
  level.position.y = 4
  opening.position.z = 3
  detached.position.x = 40
  const nodes = new Map<string, Group | Mesh>([
    ['opening', opening],
    ['site', site],
    ['level', level],
    ['wall', wall],
    ['building', building],
    ['detached', detached],
  ])
  const excluded = new Set(['site'])
  let visits = 0
  const update = opening.updateWorldMatrix.bind(opening)
  opening.updateWorldMatrix = (...args) => {
    visits++
    update(...args)
  }
  const check = () => {
    site.updateMatrixWorld()
    const expected = new Box3()
    visits = 0
    for (const [id, obj] of nodes) if (!excluded.has(id)) expected.expandByObject(obj)
    const previousVisits = visits
    visits = 0
    expect(fitShadowBounds(new Box3(), { nodes, excluded })).toEqual(expected)
    expect(visits).toBe(1)
    return previousVisits
  }
  expect(check()).toBe(4)
  building.position.z = -8
  wall.position.y = 6
  expect(check()).toBe(4)
  site.add(wall)
  expect(check()).toBe(2)
  nodes.clear()
  expect(fitShadowBounds(new Box3(), { nodes, excluded }).isEmpty()).toBe(true)
  geometry.dispose()
})
