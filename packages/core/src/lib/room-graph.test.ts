import { expect, test } from 'bun:test'
import { type Point2D, polygonSignature } from './room-graph'

function allRotations(points: Point2D[]) {
  const keys = points.map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`)
  return (
    [keys, [...keys].reverse()]
      .flatMap((ring) => ring.map((_, i) => [...ring.slice(i), ...ring.slice(0, i)].join('|')))
      .sort()[0] ?? ''
  )
}

test('canonical signatures match exhaustive rotation, including repeated and rounded vertices', () => {
  const alphabet = [
    { x: 1, y: 1 },
    { x: 1.0001, y: 1 },
    { x: -3, y: 12 },
    { x: -3, y: 1e21 },
  ]
  function enumerate(points: Point2D[]) {
    expect(polygonSignature(points)).toBe(allRotations(points))
    if (points.length === 6) return
    for (const next of alphabet) enumerate([...points, next])
  }
  enumerate([])
})
