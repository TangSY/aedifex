import { describe, expect, test } from 'bun:test'
import type { PointAskSubmit } from '../agent-operations/point-context'
import {
  canEnrichPointAsk,
  hasPointAskHandler,
  registerPointAskHandler,
  submitPointAsk,
} from './point-ask'

// Point and ask is offered only where a host answers it (the open-source editor has no chat), and
// an ask is never lost silently: no handler or a throwing one comes back as a reason in words.
const submit = { askId: 'ask_1', text: 'Make it wider' } as unknown as PointAskSubmit

describe('the point-ask handler', () => {
  test('is absent until a host registers, and gone when it unregisters', () => {
    expect(hasPointAskHandler()).toBe(false)
    const off = registerPointAskHandler(async () => ({ ok: true }))
    expect(hasPointAskHandler()).toBe(true)
    off()
    expect(hasPointAskHandler()).toBe(false)
  })

  test('hands the ask to the handler and returns its answer', async () => {
    const seen: string[] = []
    const off = registerPointAskHandler(async (s) => {
      seen.push(s.askId)
      return { ok: true }
    })

    expect(await submitPointAsk(submit)).toEqual({ ok: true })
    expect(seen).toEqual(['ask_1'])
    off()
  })

  test('with no handler, says it is unavailable instead of dropping the ask', async () => {
    const result = await submitPointAsk(submit)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('unavailable')
  })

  test('a throwing handler is an error result, not an exception', async () => {
    const off = registerPointAskHandler(async () => {
      throw new Error('socket closed')
    })
    const result = await submitPointAsk(submit)

    expect(result).toEqual({ ok: false, code: 'error', message: 'socket closed' })
    off()
  })

  test('a stale unregister does not remove a newer handler', () => {
    const offOld = registerPointAskHandler(async () => ({ ok: true }))
    const offNew = registerPointAskHandler(async () => ({ ok: true }))
    offOld()

    expect(hasPointAskHandler()).toBe(true)
    offNew()
  })

  test('the host must authorize region pixel evidence at submit time, and the photo survives revocation', async () => {
    let allowed = true
    const received: PointAskSubmit[] = []
    const off = registerPointAskHandler(
      async (value) => {
        received.push(value)
        return { ok: true, retainPin: true }
      },
      { allowEnrichedRegions: () => allowed },
    )
    const context: PointAskSubmit['context'] = {
      kind: 'scene-point',
      version: 1,
      askId: submit.askId,
      capturedAt: new Date().toISOString(),
      source: 'editor',
      gesture: 'region',
      level: { id: 'level_1', name: 'Level 1' },
      targets: [],
      camera: {
        position: [1, 2, 3],
        target: [0, 0, 0],
        fov: 50,
        aspect: 1,
        projection: 'perspective',
      },
      inRegion: { ids: ['wall_1'], more: 0, visible: [{ id: 'wall_1', share: 1 }] },
      image: {
        dataUrl: 'photo',
        width: 32,
        height: 32,
        marked: false,
        segmented: { dataUrl: 'map', width: 32, height: 32 },
      },
    }
    try {
      expect(canEnrichPointAsk()).toBe(true)
      expect(await submitPointAsk({ ...submit, context })).toEqual({ ok: true, retainPin: true })
      expect(received[0]?.context.image?.segmented?.dataUrl).toBe('map')
      allowed = false
      await submitPointAsk({ ...submit, context })
      expect(received[1]?.context.inRegion).toBeUndefined()
      expect(received[1]?.context.image?.segmented).toBeUndefined()
      expect(received[1]?.context.image?.dataUrl).toBe('photo')
    } finally {
      off()
    }
  })
})

test('save requests never fall through to a question handler', async () => {
  const received: string[] = []
  const ask = async () => {
    received.push('ask')
    return { ok: true as const }
  }
  const save = async () => {
    received.push('save')
    return { ok: true as const, retainPin: true }
  }
  const off = registerPointAskHandler(ask)
  expect((await submitPointAsk(submit, 'save')).ok).toBe(false)
  off()
  const both = registerPointAskHandler(ask, { saveHandler: save })
  await submitPointAsk(submit)
  await submitPointAsk(submit, 'save')
  both()
  const comments = registerPointAskHandler(save, { commentOnly: true })
  await submitPointAsk(submit)
  await submitPointAsk(submit, 'save')
  comments()
  expect(received).toEqual(['ask', 'save', 'save', 'save'])
})
