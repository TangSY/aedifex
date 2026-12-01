'use client'

import type { PlantingPoint } from '@aedifex/core/schema/nature'
import { type GardenKind, isGardenKind, RockNode } from '@aedifex/core/schema/nature'
import { EDITOR_LAYER, useEditor, useRegistryToolContext, visibleScene } from '@aedifex/editor'
import { createPortal, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BufferGeometry,
  Line,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three'
import { installGardenInput, useGardenController, useGardenKeys } from './authoring'
import { useGardenAuthoring } from './authoring-store'
import { type GroundRead, siteGardenGround, terrainGround } from './ground'
import { snapGardenPoint } from './movement'
import { gardenSiteFrame, rockFootprintAt } from './placement'
import { gardenPointerGround } from './pointer-ground'
import { buildRockGeometry } from './portable-geometry'

const finishTool = () => {
  useEditor.getState().setTool(null)
  useEditor.getState().setMode('select')
}

const circle = (point: PlantingPoint, radius: number): PlantingPoint[] =>
  Array.from({ length: 48 }, (_, i) => {
    const angle = (i / 48) * Math.PI * 2
    return [point[0] + radius * Math.cos(angle), point[1] + radius * Math.sin(angle)]
  })

function GardenDraftLine({
  points,
  closed,
  ground,
  invalid,
}: {
  points: PlantingPoint[]
  closed: boolean
  ground: GroundRead
  invalid: boolean
}) {
  const object = useMemo(() => {
    const samples: Vector3[] = []
    for (let index = 0; index < points.length; index++) {
      const point = points[index]!
      const next = points[index + 1] ?? (closed ? points[0] : null)
      samples.push(new Vector3(point[0], ground.heightAt(...point) + 0.05, point[1]))
      if (!next) continue
      const divisions = Math.min(
        20,
        Math.ceil(Math.hypot(next[0] - point[0], next[1] - point[1]) / 0.2),
      )
      for (let step = 1; step < divisions; step++) {
        const x = point[0] + ((next[0] - point[0]) * step) / divisions
        const z = point[1] + ((next[1] - point[1]) * step) / divisions
        samples.push(new Vector3(x, ground.heightAt(x, z) + 0.05, z))
      }
    }
    const geometry = new BufferGeometry().setFromPoints(samples)
    const material = new LineBasicMaterial({
      color: invalid ? '#f45555' : '#66d39e',
      depthTest: false,
    })
    const line = closed ? new LineLoop(geometry, material) : new Line(geometry, material)
    line.layers.set(EDITOR_LAYER)
    line.renderOrder = 999
    line.raycast = () => undefined
    return line
  }, [points, ground, closed, invalid])
  useEffect(
    () => () => {
      object.geometry.dispose()
      object.material.dispose()
    },
    [object],
  )
  return <primitive object={object} />
}

function RockGhost({
  point,
  seed,
  ground,
  defaults,
}: {
  point: PlantingPoint
  seed: number
  ground: GroundRead
  defaults?: Record<string, unknown>
}) {
  const ghost = useMemo(() => {
    const result = RockNode.safeParse({ ...defaults, polygon: rockFootprintAt([0, 0]), seed })
    if (!result.success) return null
    const object = buildRockGeometry(result.data, {
      resolve: () => undefined,
      children: [],
      siblings: [],
      parent: null,
    })
    object.traverse((part) => {
      if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
      part.material.transparent = true
      part.material.opacity = 0.46
      part.material.depthWrite = false
      part.material.color.set('#8cdfb9')
      part.castShadow = false
      part.receiveShadow = false
      part.layers.set(EDITOR_LAYER)
      part.raycast = () => undefined
    })
    return object
  }, [seed, defaults])
  useEffect(
    () => () =>
      ghost?.traverse((part) => {
        if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
        part.geometry.dispose()
        part.material.dispose()
      }),
    [ghost],
  )
  if (!ghost) return null
  const terrainY = Math.min(...rockFootprintAt(point).map(([x, z]) => ground.heightAt(x, z)))
  return (
    <group position={[point[0], terrainY, point[1]]}>
      <primitive object={ghost} />
    </group>
  )
}

function GardenCanvas({ kind }: { kind: GardenKind }) {
  const context = useRegistryToolContext()
  const { camera, gl, scene } = useThree()
  const site = gardenSiteFrame(context.sceneApi.nodes(), context.activeLevelId).site
  const points = useGardenAuthoring((state) => state.points)
  const message = useGardenAuthoring((state) => state.message)
  const mode = useGardenAuthoring((state) => state.mode)
  const radius = useGardenAuthoring((state) => state.radius)
  const brush = kind === 'trees:lawn' && mode === 'brush'
  const terrainOnly = brush || kind === 'trees:lawn' || kind === 'trees:rock'
  const defaults = useEditor((state) => state.toolDefaults[kind])
  const [hover, setHover] = useState<PlantingPoint | null>(null)
  const controller = useGardenController({
    ...context,
    siteId: site?.id ?? null,
    kind,
    finishTool,
    defaults,
  })
  const latest = useRef(controller)
  latest.current = controller
  useGardenKeys('3d', { ...controller, cancel: finishTool })
  useEffect(() => {
    const canvas = gl.domElement
    const nodes = context.sceneApi.nodes()
    const ground = terrainOnly ? terrainGround(site) : siteGardenGround({ site, nodes })
    return installGardenInput(canvas, {
      view: '3d',
      project: (event) =>
        site ? gardenPointerGround({ event, camera, canvas, site, ground }) : null,
      onHover: (point, event) =>
        setHover(point && !brush ? snapGardenPoint(point, event?.altKey) : point),
      onClick: (point, altKey) => latest.current.click(snapGardenPoint(point, altKey)),
      onFinish: () => {
        if (kind !== 'trees:rock') latest.current.finish()
      },
      brush: brush
        ? {
            startBrush: (point) => latest.current.startBrush(point),
            moveBrush: (point) => latest.current.moveBrush(point),
            finishBrush: () => latest.current.finishBrush(),
            cancelBrush: () => latest.current.cancelBrush(),
          }
        : undefined,
      isNavigating: () => visibleScene(useEditor.getState()) === '2d' || context.isCameraDragging(),
    })
  }, [camera, gl, site, context.sceneApi, context.isCameraDragging, kind, brush, terrainOnly])
  const ground = useMemo(
    () =>
      terrainOnly
        ? terrainGround(site)
        : siteGardenGround({ site, nodes: context.sceneApi.nodes() }),
    [site, context.sceneApi, terrainOnly],
  )
  let preview = hover ? [...points, hover] : points
  if (brush) preview = hover ? circle(hover, radius) : []
  else if (kind === 'trees:rock') preview = hover ? rockFootprintAt(hover) : []
  const closed = kind !== 'trees:hedge' && preview.length >= 3
  return createPortal(
    <group userData={{ pascalExport: 'strip' }}>
      {kind === 'trees:rock' && hover && (
        <RockGhost defaults={defaults} ground={ground} point={hover} seed={controller.seed} />
      )}
      {preview.length >= 2 && (
        <GardenDraftLine
          points={preview}
          ground={ground}
          closed={closed}
          invalid={Boolean(message)}
        />
      )}
      {!brush &&
        (hover ? [...points, hover] : points).map(([x, z], index) => (
          <mesh
            layers={EDITOR_LAYER}
            key={index}
            position={[x, ground.heightAt(x, z) + 0.05, z]}
            raycast={() => undefined}
          >
            <sphereGeometry args={[0.055, 10, 8]} />
            <meshBasicMaterial color={message ? '#f45555' : '#66d39e'} depthTest={false} />
          </mesh>
        ))}
    </group>,
    scene,
  )
}

export default function GardenCanvasTool() {
  const tool = useEditor((state) => state.tool)
  return tool && isGardenKind(tool) ? <GardenCanvas key={tool} kind={tool} /> : null
}
