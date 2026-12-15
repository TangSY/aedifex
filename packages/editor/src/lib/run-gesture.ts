import {
  type AnyNodeId,
  beginSceneHistoryPauseSession,
  runAsSingleSceneHistoryStep,
  runSceneHistoryDraftWrite,
  sceneHistoryDraftRevertUpdates,
  settleSceneHistoryDrafts,
  useScene,
} from '@aedifex/core'
import { beginGesture, type GestureHandle, type GestureSpec } from './gesture-lifecycle'

type RunGestureSpec = Omit<GestureSpec, 'onCancel'> & {
  onCancel?: GestureSpec['onCancel']
  onEnd?: () => void
}

export type RunningGesture = Pick<
  GestureHandle,
  'active' | 'capturePointer' | 'cancel' | 'trackOverride'
> & {
  preview: (draw: () => void) => void
  commit: (write: () => void) => void
}

/**
 * Live previews belong to the control or an override store. Only the synchronous
 * final write participates in history, so unrelated edits remain undoable.
 */
export function runGesture({ onCancel, onEnd, ...spec }: RunGestureSpec): RunningGesture {
  const handle = beginGesture({
    ...spec,
    onCancel: (reason) => {
      try {
        onCancel?.(reason)
      } finally {
        onEnd?.()
      }
    },
  })
  return {
    get active() {
      return handle.active
    },
    capturePointer: handle.capturePointer,
    cancel: handle.cancel,
    trackOverride: handle.trackOverride,
    preview(draw) {
      if (!handle.active) return
      try {
        draw()
      } catch (error) {
        handle.cancel()
        throw error
      }
    },
    commit(write) {
      handle.finish(() => {
        try {
          runAsSingleSceneHistoryStep(useScene, write)
        } finally {
          onEnd?.()
        }
      })
    },
  }
}

/** Both views co-own a move. Preserve edits made by others on the same nodes. */
export function revertMoveDraft(ids: Iterable<AnyNodeId>) {
  const updates = sceneHistoryDraftRevertUpdates(ids)
  if (updates.length) runSceneHistoryDraftWrite(() => useScene.getState().updateNodes(updates))
}

export function recordMoveGesture(
  { id, affectedIds }: { id: AnyNodeId; affectedIds: readonly AnyNodeId[] },
  write: () => void,
) {
  const session = beginSceneHistoryPauseSession(useScene, { gesture: id })
  try {
    session.commitStep(() => runAsSingleSceneHistoryStep(useScene, write))
    settleSceneHistoryDrafts(affectedIds)
  } finally {
    session.end()
  }
}
