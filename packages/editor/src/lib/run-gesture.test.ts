import { afterEach, beforeEach, expect, test } from 'bun:test'
import {
  BuildingNode,
  beginSceneHistoryDraft,
  clearSceneHistory,
  LevelNode,
  runSceneHistoryDraftWrite,
  useLiveNodeOverrides,
  useLiveTransforms,
  useScene,
} from '@aedifex/core'
import { act, createElement, type PointerEvent as ReactPointerEvent } from 'react'
import { beginNumberGesture, useNumberGesture } from '../components/ui/controls/use-number-gesture'
import { withSelectionHarness } from '../test-utils/selection-harness'
import { cancelGestures, hasLiveGestures } from './gesture-lifecycle'
import { recordMoveGesture, revertMoveDraft, runGesture } from './run-gesture'

const building = BuildingNode.parse({ id: 'building_gesture', children: ['level_gesture'] })
const level = LevelNode.parse({ id: 'level_gesture', parentId: building.id, name: 'original' })
const move = { id: level.id, affectedIds: [level.id] }
const scene = useScene.getState()
const temporal = useScene.temporal.getState()
const raf = globalThis.requestAnimationFrame
const cancelRaf = globalThis.cancelAnimationFrame
beforeEach(() => {
  globalThis.requestAnimationFrame = () => 0
  globalThis.cancelAnimationFrame = () => {}
  useScene.setState({
    nodes: { [building.id]: building, [level.id]: level },
    rootNodeIds: [building.id],
  })
  clearSceneHistory()
})
afterEach(() => {
  cancelGestures('unmount')
  useLiveNodeOverrides.getState().clear(level.id)
  useLiveTransforms.getState().clear(level.id)
  useScene.setState(scene)
  useScene.temporal.setState(temporal)
  globalThis.requestAnimationFrame = raf
  globalThis.cancelAnimationFrame = cancelRaf
})

test('numeric controls stage a single callback locally and batch its final writes without swallowing another edit', () => {
  const calls: number[] = []
  const gesture = beginNumberGesture(
    {
      value: 1,
      onChange: (next) => {
        calls.push(next)
        useScene.getState().updateNode(level.id, { name: String(next) })
        useScene.getState().updateNode(building.id, { name: String(next) })
      },
    },
    () => {},
  )
  gesture.preview(2)
  gesture.preview(3)
  expect(calls).toEqual([])
  useScene.getState().updateNode(level.id, { name: 'parallel' })
  gesture.commit(4)
  gesture.commit(5)
  expect(calls).toEqual([4])
  expect(useScene.temporal.getState().pastStates).toHaveLength(2)
  useScene.temporal.getState().undo()
  expect(useScene.getState().nodes[level.id]?.name).toBe('parallel')
  expect(useScene.getState().nodes[building.id]?.name).toBe(building.name)
})

test('history cancels only the numeric preview, retaining older and newer independent overrides', () => {
  useLiveNodeOverrides.getState().set(level.id, { color: 'blue' })
  const gesture = beginNumberGesture(
    {
      value: 1,
      restoreOnCommit: false,
      onChange: (height) => {
        useLiveNodeOverrides.getState().set(level.id, { height })
        useLiveTransforms.getState().set(level.id, { position: [0, height, 0], rotation: 0 })
      },
      onCommit: () => {
        throw Error('unexpected commit')
      },
    },
    () => {},
  )
  gesture.preview(2)
  gesture.preview(3)
  useLiveTransforms.getState().set(level.id, { position: [4, 5, 6], rotation: 0 })
  expect(cancelGestures('history')).toBe(true)
  gesture.commit(3)
  expect(useLiveNodeOverrides.getState().get(level.id)).toEqual({ color: 'blue' })
  expect(useLiveTransforms.getState().get(level.id)?.position).toEqual([4, 5, 6])
  expect(useScene.temporal.getState().pastStates).toHaveLength(0)
})

test('mixed inputs explicitly applying the first value still update all and stage it before commit', () => {
  const values: number[] = []
  const gesture = beginNumberGesture(
    {
      value: 1,
      mixed: true,
      onChange: (next) => values.push(next),
      onCommit: () => values.push(2),
    },
    () => {},
  )
  gesture.commit(1)
  expect(values).toEqual([1, 2])
})

test('preview exceptions release capture and run cancellation exactly once', () => {
  const events: string[] = []
  const gesture = runGesture({
    kind: 'test',
    onCancel: () => events.push('cancel'),
    onEnd: () => events.push('end'),
  })
  gesture.capturePointer(
    { hasPointerCapture: () => true, releasePointerCapture: () => events.push('release') },
    7,
  )
  expect(() =>
    gesture.preview(() => {
      throw Error('preview failed')
    }),
  ).toThrow('preview failed')
  gesture.cancel()
  gesture.commit(() => events.push('commit'))
  expect(events).toEqual(['cancel', 'end', 'release'])
  expect(hasLiveGestures()).toBe(false)
})

test('a split-view drop leaves one history step and cannot be reverted by the other view on teardown', () => {
  const endPlan = beginSceneHistoryDraft(level.id, level)
  const endViewer = beginSceneHistoryDraft(level.id, level)
  try {
    runSceneHistoryDraftWrite(() => useScene.getState().updateNode(level.id, { name: 'preview' }))
    useScene.getState().updateNode(building.id, { name: 'independent' })
    revertMoveDraft(move.affectedIds)
    expect(useScene.getState().nodes[level.id]?.name).toBe('original')
    recordMoveGesture(move, () => {
      useScene.getState().updateNode(level.id, { name: 'placed' })
      useScene.getState().updateNode(building.id, { name: 'derived' })
    })
    endPlan()
    revertMoveDraft(move.affectedIds)
    expect(useScene.getState().nodes[level.id]?.name).toBe('placed')
    expect(useScene.temporal.getState().pastStates).toHaveLength(2)
    useScene.temporal.getState().undo()
    expect(useScene.getState().nodes[level.id]?.name).toBe('original')
    expect(useScene.getState().nodes[building.id]?.name).toBe('independent')
  } finally {
    endPlan()
    endViewer()
  }
})

test('mounted numeric gesture ignores other pointers, commits once, cancels on window blur and unmount', async () => {
  await withSelectionHarness(async ({ render }) => {
    const writes: number[] = []
    let control!: ReturnType<typeof useNumberGesture>
    const captured = new Set<number>()
    const target = {
      setPointerCapture: (id: number) => captured.add(id),
      hasPointerCapture: (id: number) => captured.has(id),
      releasePointerCapture: (id: number) => captured.delete(id),
    }
    function Probe() {
      control = useNumberGesture({ value: 1, onChange: (value) => writes.push(value) })
      return null
    }
    const press = {
      pointerId: 7,
      button: 0,
      currentTarget: target,
      preventDefault: () => {},
    } as unknown as ReactPointerEvent
    await render(createElement(Probe))
    await act(async () => {
      control.begin(press)
      control.update(2)
      control.update(3)
      control.pointerHandlers.onPointerUp({ ...press, pointerId: 8 })
    })
    expect(control.isDragging).toBe(true)
    expect(control.shown).toBe(3)
    expect(captured.has(7)).toBe(true)
    expect(writes).toEqual([])
    await act(async () => {
      control.pointerHandlers.onPointerUp(press)
      control.pointerHandlers.onLostPointerCapture(press)
    })
    expect(writes).toEqual([3])
    expect(captured.size).toBe(0)
    await act(async () => {
      control.begin(press)
      control.update(4)
    })
    await act(async () => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(captured.size).toBe(0)
    expect(control.isDragging).toBe(false)
    await act(async () => {
      control.begin()
      control.update(5)
    })
    await render(null)
    expect(writes).toEqual([3])
    expect(hasLiveGestures()).toBe(false)
  })
})
