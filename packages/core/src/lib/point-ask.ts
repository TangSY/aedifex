import { create } from 'zustand'
import type { PointAskSubmit, PointAskSubmitResult } from '../agent-operations/point-context'

// The door between Point and ask's scene side and whoever answers it (the hosted chat). The open
// source editor has no chat, so the mode is offered only while a host has registered a handler:
// `useHasPointAskHandler` drives the toolbar button and the C key.

export type PointAskHandler = (submit: PointAskSubmit) => Promise<PointAskSubmitResult>
export type PointAskHandlerOptions = {
  allowEnrichedRegions?: boolean | (() => boolean)
  commentOnly?: boolean
  saveHandler?: PointAskHandler
}

type Registration = { handler: PointAskHandler; options: PointAskHandlerOptions }

const useHandlerStore = create<{ registration: Registration | null }>(() => ({
  registration: null,
}))

/** The chat registers on mount; the returned function unregisters it (only its own registration). */
export function registerPointAskHandler(
  handler: PointAskHandler,
  options: PointAskHandlerOptions = {},
): () => void {
  const registration = { handler, options }
  useHandlerStore.setState({ registration })
  return () => {
    if (useHandlerStore.getState().registration === registration) {
      useHandlerStore.setState({ registration: null })
    }
  }
}

export function useHasPointAskHandler(): boolean {
  return useHandlerStore((state) => state.registration !== null)
}

export function usePointAskCommentOnly(): boolean {
  return useHandlerStore((state) => state.registration?.options.commentOnly === true)
}

export function hasPointAskHandler(): boolean {
  return useHandlerStore.getState().registration !== null
}

export function canEnrichPointAsk(): boolean {
  const allow = useHandlerStore.getState().registration?.options.allowEnrichedRegions
  try {
    return (typeof allow === 'function' ? allow() : allow) === true
  } catch {
    return false
  }
}

/** Hands an ask to the registered handler; with none, the person is told it is unavailable. */
export async function submitPointAsk(
  submit: PointAskSubmit,
  intent: 'ask' | 'save' = 'ask',
): Promise<PointAskSubmitResult> {
  const host = useHandlerStore.getState().registration
  const handler =
    intent === 'save' && !host?.options.commentOnly ? host?.options.saveHandler : host?.handler
  if (!handler)
    return {
      ok: false,
      code: 'unavailable',
      message:
        intent === 'save'
          ? 'Saving comments is unavailable here.'
          : 'Point and ask needs the chat, which is not available here.',
    }
  try {
    const { context } = submit
    if (canEnrichPointAsk() || !(context?.inRegion?.visible || context?.image?.segmented)) {
      return await handler(submit)
    }
    const { inRegion, image, ...point } = context
    const ordinaryRegion = inRegion?.visible ? undefined : inRegion
    const ordinaryImage = image
      ? {
          url: image.url,
          dataUrl: image.dataUrl,
          width: image.width,
          height: image.height,
          marked: image.marked,
        }
      : undefined
    return await handler({
      ...submit,
      context: {
        ...point,
        ...(ordinaryRegion && { inRegion: ordinaryRegion }),
        ...(ordinaryImage && { image: ordinaryImage }),
      },
    })
  } catch (error) {
    return {
      ok: false,
      code: 'error',
      message: error instanceof Error ? error.message : 'Aedifex could not take this ask.',
    }
  }
}
