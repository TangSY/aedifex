import { emitter, type PointAskPin, registerPointAskHandler } from '@aedifex/core'
import { useViewer } from '@aedifex/viewer'
import { createPin, usePointAsk } from '../../store/use-point-ask'
import { chatWentIdle, closeBubble, lookAtAsk, removeAsk, retryAsk, sendBubble } from './session'
import type { PointViewport } from './types'

export type SpatialCommentPin = {
  askId: string
  text: string
  anchor: [number, number, number]
  levelId?: string | null
  viewport?: PointViewport
  label?: string
}

/** Place a host-owned pin, or reveal a previously hidden pin by id. */
export function showPointAskPin(comment: SpatialCommentPin | string) {
  const state = usePointAsk.getState()
  if (typeof comment === 'string') {
    state.setPinVisible(comment, true)
    return
  }
  const { askId, text, anchor, levelId, viewport, label } = comment
  if (!askId || !anchor.every(Number.isFinite)) return
  const pin = state.pins[askId]
  state.addPin({
    ...pin,
    local: pin?.local ?? null,
    createdAt: pin?.createdAt ?? Date.now(),
    model: pin ? { ...pin.model, text } : createPin({ askId, text, targetIds: [] }),
    anchor: [...anchor],
    levelId: levelId === undefined ? (pin?.levelId ?? null) : levelId,
    label: label ?? pin?.label ?? 'Comment',
    viewport: viewport ?? pin?.viewport,
    behavior: 'persistent',
    hidden: false,
    retireAt: null,
  })
}

export function hidePointAskPin(askId: string) {
  usePointAsk.getState().setPinVisible(askId, false)
}

export function removePointAskPin(askId: string) {
  removeAsk(askId)
}

/** Bind the built-in composer to comments kept only in the mounted project session. */
export function registerSessionPointComments({
  projectId,
  allowEnrichedRegions = false,
}: {
  projectId: string
  allowEnrichedRegions?: boolean
}): () => void {
  const ownsProject = () => useViewer.getState().projectId === projectId
  const ids = new Set<string>()
  const unregister = registerPointAskHandler(
    async ({ askId }) => {
      if (!ownsProject()) {
        return {
          ok: false,
          code: 'unavailable',
          message: 'This comment belongs to another project.',
        }
      }
      ids.add(askId)
      return { ok: true, retainPin: true }
    },
    { commentOnly: true, allowEnrichedRegions: () => allowEnrichedRegions && ownsProject() },
  )
  const onPin = ({ askId, action }: PointAskPin) => {
    if (action === 'remove' && ownsProject() && ids.delete(askId)) removeAsk(askId)
  }
  emitter.on('point-ask:pin', onPin)
  return () => {
    unregister()
    emitter.off('point-ask:pin', onPin)
    for (const askId of ids) removeAsk(askId)
    ids.clear()
  }
}

// What a host app (the hosted chat) tells Point and ask about itself, without importing the store.

/** Send the open Point and ask bubble through the session pipeline. */
export function sendPointAskBubble(
  text: string,
  from: { x: number; y: number; width: number; height: number; intent?: 'ask' | 'save' },
): Promise<void> {
  return sendBubble(text, from)
}

/** Dismiss or close the open Point and ask bubble. */
export function closePointAskBubble(kind: 'send' | 'dismiss' = 'dismiss') {
  closeBubble(kind)
}

/** Frame the camera on a planted ask/comment pin. */
export function lookAtPointAsk(askId: string) {
  lookAtAsk(askId)
}

/** The host's "Playful touches" setting: false turns the region flash, the ripples and the sounds off. */
export function setPointAskPlayful(playful: boolean) {
  usePointAsk.getState().setPlayful(playful)
}

/** Aedifex is on a turn: the bubble's Send says Queue, and a new ask waits its turn. */
export function setPointAskBusy(busy: boolean) {
  usePointAsk.getState().setBusy(busy)
  if (!busy) chatWentIdle()
}

/**
 * Messages already wait in the chat's queue (or are held there after an error): a new ask goes
 * behind them, and the bubble says Queue, though Aedifex is on no turn.
 */
export function setPointAskBehindQueue(behindQueue: boolean) {
  usePointAsk.getState().setBehindQueue(behindQueue)
}

/**
 * The chat's Retry on a message that was a Point and ask: the same ask again, with its own pin. False
 * when the editor no longer has the pin (a reload, a collaborator's ask): the chat sends the words
 * again as a plain message.
 */
export function retryPointAsk(askId: string): Promise<boolean> {
  return retryAsk(askId)
}
