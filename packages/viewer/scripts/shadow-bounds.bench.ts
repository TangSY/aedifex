import { Box3, BoxGeometry, Group, Mesh, type Object3D } from 'three'
import { fitShadowBounds } from '../src/components/viewer/shadow-bounds'

const geometry = new BoxGeometry()
const nodes = new Map<string, Object3D>()
const building = new Group()
nodes.set('building', building)
for (let floor = 0; floor < 10; floor++) {
  const level = new Group()
  level.position.y = floor * 3.2
  building.add(level)
  nodes.set(`level_${floor}`, level)
  for (let i = 0; i < 100; i++) {
    const wall = new Mesh(geometry)
    const opening = new Mesh(geometry)
    wall.position.set((i % 10) * 4, 0, Math.floor(i / 10) * 4)
    opening.position.y = 1
    wall.add(opening)
    level.add(wall)
    nodes.set(`wall_${floor}_${i}`, wall)
    nodes.set(`opening_${floor}_${i}`, opening)
  }
}
building.updateMatrixWorld()
const reference = new Box3()
const fit = new Box3()
const registry = { nodes, excluded: new Set<string>() }
const baseline: number[] = []
const optimized: number[] = []
for (let i = 0; i < 120; i++) {
  building.position.x = i % 2
  const start = performance.now()
  reference.makeEmpty()
  for (const object of nodes.values()) reference.expandByObject(object)
  const split = performance.now()
  fitShadowBounds(fit, registry)
  const end = performance.now()
  if (!reference.equals(fit)) throw Error('Shadow bounds differ')
  if (i >= 19) {
    baseline.push(split - start)
    optimized.push(end - split)
  }
}
const median = (samples: number[]) => samples.sort((a, b) => a - b)[50]
console.log('median ms', median(baseline), median(optimized))
geometry.dispose()
