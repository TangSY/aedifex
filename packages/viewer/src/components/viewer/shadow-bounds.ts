import type { Box3, Object3D } from 'three'

export function fitShadowBounds(
  box: Box3,
  { nodes, excluded }: { nodes: ReadonlyMap<string, Object3D>; excluded: ReadonlySet<string> },
) {
  // expandByObject includes descendants. Registered levels, walls and
  // openings below another registered root have already been covered.
  const objects = new Set<Object3D>()
  for (const [id, object] of nodes) if (!excluded.has(id)) objects.add(object)
  box.makeEmpty()
  for (const object of objects) {
    let ancestor = object.parent
    while (ancestor && !objects.has(ancestor)) ancestor = ancestor.parent
    if (!ancestor) box.expandByObject(object)
  }
  return box
}
