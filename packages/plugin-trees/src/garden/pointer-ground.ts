import { FLAT_GROUND_Y, raycastTerrain, type SiteNode, terrainFieldOf } from '@aedifex/core'
import type { PlantingPoint } from '@aedifex/core/schema/nature'
import { type Camera, Raycaster, Vector2 } from 'three'
import type { GroundRead } from './ground'

export function gardenPointerGround({
  event,
  camera,
  canvas,
  site,
  ground,
}: {
  event: Pick<MouseEvent, 'clientX' | 'clientY'>
  camera: Camera
  canvas: HTMLCanvasElement
  site: SiteNode | null
  ground: GroundRead
}): PlantingPoint | null {
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return null
  const pointer = new Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    1 - ((event.clientY - rect.top) / rect.height) * 2,
  )
  const raycaster = new Raycaster()
  raycaster.setFromCamera(pointer, camera)
  const { origin, direction } = raycaster.ray
  if (Math.abs(direction.y) < 1e-7) return null
  const terrain = terrainFieldOf(site)
  const hit = terrain ? raycastTerrain(terrain, origin.toArray(), direction.toArray()) : null
  const onFlat = (FLAT_GROUND_Y - origin.y) / direction.y
  if (!hit && onFlat <= 0) return null
  const base: PlantingPoint = hit
    ? [hit.x, hit.z]
    : [origin.x + direction.x * onFlat, origin.z + direction.z * onFlat]
  let point = base
  for (let step = 0; step < 6; step++) {
    const distance = (ground.heightAt(...point) - origin.y) / direction.y
    if (distance <= 0) return base
    const next: PlantingPoint = [
      origin.x + direction.x * distance,
      origin.z + direction.z * distance,
    ]
    if (Math.hypot(next[0] - point[0], next[1] - point[1]) < 0.0001) return next
    point = next
  }
  return base
}
