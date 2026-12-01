import {
  FLAT_GROUND_Y,
  type GeometryContext,
  persistedTerrainFieldOf,
  type TerrainField,
  terrainFieldOf,
} from '@aedifex/core'
import type { HedgeNode, LawnNode, PlantingNode, RockNode } from '@aedifex/core/schema/nature'
import { plantingContains, plantingEdgeDistance, valueNoise3 } from '@aedifex/core/schema/nature'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import { attribute, Fn, positionLocal, sin, time } from 'three/tsl'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { gardenContextNodes, siteGardenGround } from './ground'
import { buildHedge } from './hedge-mesh'
import { buildLawn, LawnBuildError } from './lawn'
import { gardenSurfaceObstacles } from './lawn-scene'
import type { LawnBuild } from './lawn-types'
import { buildPlanting } from './planting-mesh'
import { rockForm } from './rock-form-builder'
import { rockSpan } from './rock-ground'

type MeshArrays = {
  position: Float32Array
  normal?: Float32Array
  color: Float32Array
  index?: Uint16Array | Uint32Array
}

function addMesh({
  group,
  data,
  name,
  twoSided = false,
  roughness = 0.9,
  shadow = true,
  wind,
}: {
  group: Group
  data: MeshArrays
  name: string
  twoSided?: boolean
  roughness?: number
  shadow?: boolean
  wind?: Float32Array
}) {
  if (!data.position.length) return
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(data.position, 3))
  geometry.setAttribute('color', new BufferAttribute(data.color, 3))
  if (data.normal) geometry.setAttribute('normal', new BufferAttribute(data.normal, 3))
  if (data.index) geometry.setIndex(new BufferAttribute(data.index, 1))
  if (!data.normal) geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const parameters = { vertexColors: true, roughness, side: twoSided ? DoubleSide : FrontSide }
  const material = wind
    ? new MeshStandardNodeMaterial(parameters)
    : new MeshStandardMaterial(parameters)
  if (wind && material instanceof MeshStandardNodeMaterial) {
    geometry.setAttribute('gardenWind', new BufferAttribute(wind, 1))
    if (geometry.boundingSphere) geometry.boundingSphere.radius += maxWind(wind)
    material.positionNode = Fn(() => {
      const position = positionLocal.toVar()
      const strength = attribute('gardenWind', 'float')
      const phase = position.x.mul(0.19).add(position.z.mul(0.13))
      const sway = sin(time.mul(1.7).add(phase)).mul(strength)
      position.x.addAssign(sway)
      position.z.addAssign(sway.mul(0.55))
      return position
    })()
  }
  const mesh = new Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = shadow
  mesh.receiveShadow = true
  group.add(mesh)
}

function maxWind(values: Float32Array) {
  return values.reduce((max, strength) => Math.max(max, strength), 0) * 1.2
}

export function staticGardenGeometry<T>(build: (node: T, ctx: GeometryContext) => Group) {
  return (node: T, ctx: GeometryContext) =>
    build(node, { ...ctx, sceneNodes: gardenContextNodes(ctx) as GeometryContext['sceneNodes'] })
}

function buildSupport(ctx: GeometryContext) {
  return siteGardenGround({
    site: ctx.parent?.type === 'site' ? ctx.parent : null,
    nodes: gardenContextNodes(ctx),
    persisted: Boolean(ctx.sceneNodes),
  })
}

export function buildHedgeGeometry(node: HedgeNode, ctx: GeometryContext): Group {
  const group = new Group()
  const { meshes } = buildHedge(node, buildSupport(ctx))
  meshes.forEach((data, index) => {
    addMesh({ group, data, name: `hedge-${index}`, twoSided: true })
  })
  return group
}

export function buildPlantingGeometry(node: PlantingNode, ctx: GeometryContext): Group {
  const group = new Group()
  const obstacles = node.parentId
    ? gardenSurfaceObstacles(node.parentId, gardenContextNodes(ctx)).flatMap(
        ({ polygons }) => polygons,
      )
    : []
  const { meshes } = buildPlanting(
    node,
    buildSupport(ctx),
    (x, z, radius) =>
      !obstacles.some(({ outer, holes }) => {
        if (plantingEdgeDistance(outer, x, z) <= radius) return true
        return (
          plantingContains(outer, x, z) &&
          !holes.some(
            (hole) => plantingContains(hole, x, z) && plantingEdgeDistance(hole, x, z) > radius,
          )
        )
      }),
  )
  meshes.forEach((data, index) => {
    addMesh({ group, data, name: `planting-${index}`, twoSided: true })
  })
  return group
}

const rockColors: Record<RockNode['rockType'], string> = {
  boulder: '#89847b',
  fjord: '#7c8384',
  granite: '#b1a39b',
  volcanic: '#514c48',
  river: '#8a8980',
  stacked: '#978c79',
  stepping: '#92958d',
}

export function buildRockGeometry(node: RockNode, ctx: GeometryContext): Group {
  const group = new Group()
  const site = ctx.parent?.type === 'site' ? ctx.parent : null
  const field = ctx.sceneNodes ? persistedTerrainFieldOf(site) : terrainFieldOf(site)
  const span = rockSpan(node, field, site ? FLAT_GROUND_Y : 0)
  const shape = rockForm.build({ ...node, ...span }, 'near')
  if (!shape) return group

  const color = new Float32Array(shape.position.length)
  const stone = new Color(rockColors[node.rockType])
  const moss = new Color('#537043')
  const lichen = new Color('#c4c6a3')
  for (let index = 0; index < color.length; index += 3) {
    const x = shape.position[index]!
    const y = shape.position[index + 1]!
    const z = shape.position[index + 2]!
    const variation = valueNoise3(node.seed, x * 2, y * 2, z * 2)
    const height = (y - span.footY) / (span.topY - span.footY)
    const stratified = node.strata ? Math.sin(y * 15 + x + z * 0.4) * 0.13 : 0
    const tint = stone
      .clone()
      .multiplyScalar(1 + variation * (0.18 + node.weathering * 0.25) + stratified)
    tint.lerp(moss, node.moss * (1 - height) * Math.max(0, variation + 0.55))
    tint.lerp(lichen, node.lichen * Math.max(0, variation) * 0.55)
    tint.toArray(color, index)
  }
  addMesh({
    group,
    data: { ...shape, color },
    name: 'rock',
    roughness: node.rockType === 'river' ? 0.56 : 0.9,
  })
  return group
}

function addLawnBlades({
  group,
  lawn,
  blades,
  live,
}: {
  group: Group
  lawn: LawnNode
  blades: LawnBuild['blades']
  live: boolean
}) {
  const tint = new Color(lawn.color)
  const shade = new Color()
  for (const chunk of blades.chunks) {
    const count = chunk.count
    if (!count) continue
    const position = new Float32Array(count * 9)
    const color = new Float32Array(position.length)
    const wind = live && lawn.wind > 0 ? new Float32Array(count * 3) : undefined
    for (let index = 0; index < count; index++) {
      const at = (chunk.start + index) * 4
      const x = blades.rootHeight[at]!
      const y = blades.rootHeight[at + 1]!
      const z = blades.rootHeight[at + 2]!
      const height = blades.rootHeight[at + 3]!
      const yaw = blades.traits[at]!
      const lean = blades.traits[at + 1]!
      const tone = blades.traits[at + 2]!
      const width = blades.traits[at + 3]!
      const across = Math.cos(yaw) * width * blades.tuftWidthScale * 0.5
      const along = Math.sin(yaw) * width * blades.tuftWidthScale * 0.5
      const bend = height * lean * 1.6
      const offset = index * 9
      position.set(
        [
          x - across,
          y,
          z + along,
          x + across,
          y,
          z - along,
          x + Math.sin(yaw) * bend,
          y + height,
          z + Math.cos(yaw) * bend,
        ],
        offset,
      )
      shade
        .copy(tint)
        .multiplyScalar(tone * 0.65)
        .toArray(color, offset)
      shade.toArray(color, offset + 3)
      shade
        .copy(tint)
        .multiplyScalar(tone * 1.15)
        .toArray(color, offset + 6)
      if (wind) wind[index * 3 + 2] = height * lawn.wind * 0.42
    }
    addMesh({
      group,
      data: { position, color },
      name: `lawn-blades-${chunk.key}`,
      wind,
      shadow: false,
      twoSided: true,
    })
  }
}

export function buildLawnGeometry(node: LawnNode, ctx: GeometryContext): Group {
  const group = new Group()
  let lawn: LawnBuild
  const live = !ctx.sceneNodes
  const field: TerrainField | null | undefined =
    live && ctx.parent?.type === 'site' ? terrainFieldOf(ctx.parent) : undefined
  try {
    lawn = buildLawn(node, gardenContextNodes(ctx), field)
  } catch (error) {
    if (error instanceof LawnBuildError) return group
    throw error
  }
  for (const [name, surface] of [
    ['lawn-ground', lawn.base],
    ['lawn-flowers', lawn.flowers],
  ] as const) {
    addMesh({
      group,
      data: {
        position: surface.positions,
        normal: surface.normals,
        color: surface.colors,
        index: surface.indices,
      },
      name,
      twoSided: name === 'lawn-flowers',
      shadow: name === 'lawn-flowers',
    })
  }
  addLawnBlades({ group, lawn: node, blades: lawn.blades, live })
  return group
}
