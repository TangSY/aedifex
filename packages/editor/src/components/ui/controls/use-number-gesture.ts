import { useLiveNodeOverrides, useLiveTransforms } from '@aedifex/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isHistoryShortcut } from '../../../lib/history'
import { runGesture } from '../../../lib/run-gesture'
import { isTypingTarget } from '../../../lib/typing-target'

type NumberCallbacks = {
  value: number
  onChange: (value: number) => void
  onCommit?: (value: number) => void
  onCancel?: () => void
  mixed?: boolean
  restoreOnCommit?: boolean
}

// Legacy two-callback panels publish previews into either live store. Remember
// only entries this callback replaced, and leave later writers' entries alone.
function watchPreview<T>(
  store: () => {
    values: Map<string, T>
    set: (id: string, value: T) => void
    clear: (id: string) => void
  },
) {
  const owned = new Map<string, { before?: T; last: T }>()
  return {
    draw(fn: () => void) {
      const before = store().values
      try {
        fn()
      } finally {
        const after = store().values
        if (before !== after) {
          for (const [id, last] of after) {
            const original = before.get(id)
            if (original === last) continue
            const previous = owned.get(id)
            owned.set(id, {
              before: previous && previous.last === original ? previous.before : original,
              last,
            })
          }
        }
      }
    },
    clear() {
      for (const [id, { before, last }] of owned) {
        const live = store()
        if (live.values.get(id) !== last) continue
        live.clear(id)
        if (before !== undefined) live.set(id, before)
      }
      owned.clear()
    },
  }
}

export function beginNumberGesture(callbacks: NumberCallbacks, end: () => void) {
  const { value, onChange, onCommit, onCancel, mixed, restoreOnCommit } = callbacks
  const overrides = watchPreview(() => {
    const { overrides: values, set, clear } = useLiveNodeOverrides.getState()
    return { values, set, clear }
  })
  const transforms = watchPreview(() => {
    const { transforms: values, set, clear } = useLiveTransforms.getState()
    return { values, set, clear }
  })
  let previewed: number | undefined
  const draw = (next: number) => {
    if (!onCommit || previewed === next) return
    previewed = next
    overrides.draw(() => transforms.draw(() => onChange(next)))
  }
  const gesture = runGesture({
    kind: 'numeric-control',
    onCancel() {
      if (onCancel) onCancel()
      else if (previewed !== undefined && restoreOnCommit !== false) draw(value)
    },
    onEnd() {
      try {
        overrides.clear()
        transforms.clear()
      } finally {
        end()
      }
    },
  })
  return {
    cancel: gesture.cancel,
    capturePointer: gesture.capturePointer,
    preview(next: number) {
      gesture.preview(() => draw(next))
    },
    commit(next: number) {
      if (!Number.isFinite(next) || (!mixed && next === value)) {
        gesture.cancel()
        return
      }
      // Some panels commit from a pending preview (e.g. a curtain grid) and
      // ignore the argument. A single callback, however, can mutate the scene.
      gesture.preview(() => draw(next))
      gesture.commit(() => (onCommit ?? onChange)(next))
    },
  }
}

export function useNumberGesture(callbacks: NumberCallbacks) {
  const [mode, setMode] = useState<'editing' | 'dragging' | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const session = useRef<ReturnType<typeof beginNumberGesture> | null>(null)
  const pointer = useRef<number | null>(null)
  const changed = useRef(false)
  const valueRef = useRef(callbacks.value)
  if (!session.current) valueRef.current = callbacks.value

  const begin = (event?: React.PointerEvent) => {
    if (session.current || (event && event.button !== 0)) return false
    event?.preventDefault()
    changed.current = false
    session.current = beginNumberGesture(callbacks, () => {
      session.current = null
      pointer.current = null
      setPreview(null)
      setMode(null)
    })
    if (event) {
      pointer.current = event.pointerId
      session.current.capturePointer(event.currentTarget, event.pointerId)
    }
    setMode(event ? 'dragging' : 'editing')
    return true
  }

  const cancel = useCallback(() => session.current?.cancel(), [])
  useEffect(() => () => session.current?.cancel('unmount'), [])
  useEffect(() => {
    if (!mode) return
    const onKey = (e: KeyboardEvent) => {
      if (mode !== 'dragging' || isTypingTarget(e.target)) return
      if (e.key !== 'Escape' && !isHistoryShortcut(e)) return
      e.preventDefault()
      e.stopPropagation()
      cancel()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', cancel)
    }
  }, [mode, cancel])

  const update = useCallback((next: number | null, live = true) => {
    if (!session.current) return
    changed.current = true
    if (next === null) return
    valueRef.current = next
    setPreview(next)
    if (live) session.current.preview(next)
  }, [])
  const commit = useCallback(
    (next: number | null) => {
      if (!changed.current || next === null) cancel()
      else session.current?.commit(next)
    },
    [cancel],
  )
  const nudge = (next: number) => {
    if (session.current || next === valueRef.current) return
    beginNumberGesture(callbacks, () => {}).commit(next)
  }
  const ownsPointer = (event: React.PointerEvent) => event.pointerId === pointer.current
  const abortPointer = (event: React.PointerEvent) => {
    if (ownsPointer(event)) cancel()
  }
  return {
    isEditing: mode === 'editing',
    isDragging: mode === 'dragging',
    shown: preview ?? callbacks.value,
    valueRef,
    begin,
    cancel,
    commit,
    nudge,
    update,
    ownsPointer,
    pointerHandlers: {
      onPointerUp(event: React.PointerEvent) {
        if (ownsPointer(event)) commit(valueRef.current)
      },
      onPointerCancel: abortPointer,
      onLostPointerCapture: abortPointer,
    },
  }
}
