import { expect, test } from 'bun:test'
import { watchColliderBuilds } from './collider-refresh'

function queue(pending: number, mounted = true) {
  const status = { pending, mounted }
  const snapshot = () =>
    watchColliderBuilds({ count: () => status.pending, mounted: () => status.mounted })
  return { status, snapshot }
}

test('drain replaces the initial collider immediately and ends polling', () => {
  const { status, snapshot } = queue(10)
  const due = snapshot()!
  status.pending = 1
  expect(due(10)).toBe(false)
  status.pending = 0
  expect(due(12)).toBe(true)
  expect(snapshot()).toBeNull()
})

test('mount with an unchanged count and a stalled item triggers only one replacement', () => {
  const { status, snapshot } = queue(1, false)
  const due = snapshot()!
  expect(due(2000)).toBe(false)
  status.mounted = true
  expect(due(2300)).toBe(false)
  expect(due(3299)).toBe(false)
  expect(due(3300)).toBe(true)
  const renewed = snapshot()!
  expect(renewed(50000)).toBe(false)
  status.pending = 0
  expect(renewed(50001)).toBe(true)
})

test('new assets arriving continuously cannot postpone a collider refresh indefinitely', () => {
  const { status, snapshot } = queue(1)
  const due = snapshot()!
  for (let i = 0; i <= 6; i++) {
    status.pending++
    expect(due(500 * i)).toBe(i === 6)
  }
})
