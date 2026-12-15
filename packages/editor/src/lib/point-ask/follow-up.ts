import { sceneRegistry } from '@aedifex/core'
import { type PerspectiveCamera, Vector3 } from 'three'
import { getEditorThreeContext } from '../../components/editor/three-context-bridge'
import type { PinRecord } from '../../store/use-point-ask'
import { projectWorldIn } from './projector'
import type { PointViewport, Rect, WorldFootprint } from './types'

const scratch = new Vector3()

/** The pin's spot now: in its first target's own frame while that exists, else where it was planted. */
export function pinWorld(pin: PinRecord): [number, number, number] {
  if (pin.behavior === 'persistent') return pin.anchor
  if (pin.local) {
    const object = sceneRegistry.nodes.get(pin.local.nodeId)
    if (object) {
      object.updateWorldMatrix(true, false)
      scratch.set(...pin.local.offset)
      object.localToWorld(scratch)
      return [scratch.x, scratch.y, scratch.z]
    }
  }
  return pin.anchor
}

// Clip before perspective division so corners behind the eye cannot mirror into the capture.
function clip(points: Vector3[], distance: (point: Vector3) => number) {
  const out: Vector3[] = []
  let previous = points.at(-1)
  if (!previous) return out
  let last = distance(previous)
  for (const point of points) {
    const next = distance(point)
    if (next >= 0 !== last >= 0) out.push(previous.clone().lerp(point, last / (last - next)))
    if (next >= 0) out.push(point)
    previous = point
    last = next
  }
  return out
}

export function footprintRect({
  footprint,
  frame,
  surface,
}: {
  footprint: WorldFootprint
  frame: DOMRect
  surface: PointViewport
}): Rect | null {
  let vertices: Vector3[]
  if (surface === '2d') {
    vertices = footprint.corners.flatMap((point) => {
      const { x, y, ok } = projectWorldIn(point, surface)
      return ok ? [new Vector3(x, y, 0)] : []
    })
  } else {
    const camera = getEditorThreeContext()?.camera as PerspectiveCamera | undefined
    if (!camera) return null
    camera.updateMatrixWorld(true)
    const local = footprint.corners.map((point) =>
      new Vector3(...point).applyMatrix4(camera.matrixWorldInverse),
    )
    const inFront = clip(local, (point) => -point.z - camera.near)
    vertices = clip(inFront, (point) => camera.far + point.z).map((point) => {
      const ndc = point.applyMatrix4(camera.projectionMatrix)
      return new Vector3(
        frame.left + ((1 + ndc.x) * frame.width) / 2,
        frame.top + ((1 - ndc.y) * frame.height) / 2,
        0,
      )
    })
  }
  vertices = clip(vertices, (p) => p.x - frame.left)
  vertices = clip(vertices, (p) => frame.right - p.x)
  vertices = clip(vertices, (p) => p.y - frame.top)
  vertices = clip(vertices, (p) => frame.bottom - p.y)
  const xs = vertices.map((p) => p.x)
  const ys = vertices.map((p) => p.y)
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys)
  return x1 > x0 && y1 > y0 ? { x0, x1, y0, y1 } : null
}
