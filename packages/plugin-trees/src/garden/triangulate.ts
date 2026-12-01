import { ShapeUtils, Vector2 } from 'three'

export function triangulatePlanPolygon(
  outline: readonly [number, number][],
): [number, number, number][] {
  return ShapeUtils.triangulateShape(
    outline.map(([x, z]) => new Vector2(x, z)),
    [],
  ) as [number, number, number][]
}
