'use client'

import { type AnyNode, type AnyNodeId, containsPoint, emitter, type SceneApi } from '@aedifex/core'
import type { PlantingPoint } from '@aedifex/core/schema/nature'
import {
  type GardenKind,
  isGardenKind,
  LAWN_LIMITS,
  LawnNode,
  type LawnStroke,
  lawnStrokePointCount,
} from '@aedifex/core/schema/nature'
import { markToolCancelConsumed, triggerSFX, useEditor, visibleScene } from '@aedifex/editor'
import { useEffect, useRef } from 'react'
import { useGardenAuthoring } from './authoring-store'
import { retainedLawn } from './lawn-scene'
import { gardenPlacementInput, validateGardenEdit } from './placement'

let pointerView: '2d' | '3d' | null = null

type Context = {
  kind: GardenKind
  siteId: string | null
  sceneApi: SceneApi
  selectNode: (id: AnyNodeId) => void
  finishTool: () => void
  defaults?: Readonly<Record<string, unknown>> | null
}

const minimum = { 'trees:lawn': 3, 'trees:hedge': 2, 'trees:planting': 3, 'trees:rock': 1 }
const maxPoints = {
  'trees:lawn': LAWN_LIMITS.maxPoints,
  'trees:planting': 64,
  'trees:hedge': 64,
  'trees:rock': 1,
}

function setDraft(points: PlantingPoint[], message: string | null = null) {
  useGardenAuthoring.setState({ points, message })
  useEditor.getState().setDraftVertexCount(points.length)
}

function placeGarden(context: Context, points: PlantingPoint[], seed: number, closed = false) {
  const result = validateGardenEdit({
    input: {
      ...context.defaults,
      parentId: context.siteId,
      type: context.kind,
      ...gardenPlacementInput(context.kind, points),
      seed,
      ...(context.kind === 'trees:hedge' && closed ? { closed: true } : {}),
      ...(context.kind === 'trees:planting' ? { area: undefined } : {}),
    },
    nodes: context.sceneApi.nodes(),
    checkLawnWork: context.kind === 'trees:lawn',
  })
  if (!result.node || !context.siteId) {
    useGardenAuthoring.setState({ message: result.error ?? 'Choose a site to place this object.' })
    return
  }
  const parentId = context.siteId as AnyNodeId
  const id = context.sceneApi.upsert(result.node as unknown as AnyNode, parentId)
  setDraft([])
  context.selectNode(id)
  context.finishTool()
  triggerSFX('sfx:item-place')
}

function samePoint(a: PlantingPoint, b: PlantingPoint) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001
}

function commitLawnStroke({
  sceneApi,
  lawnId,
  stroke,
  replacement,
}: {
  sceneApi: SceneApi
  lawnId: AnyNodeId
  stroke: LawnStroke
  replacement: ReturnType<typeof useGardenAuthoring.getState>['flower']
}) {
  const stored = sceneApi.get(lawnId)
  const result = LawnNode.safeParse(stored)
  if (!result.success) return
  const node = result.data
  const strokes = [...node.strokes, stroke]
  if (lawnStrokePointCount(strokes) > LAWN_LIMITS.maxStrokePoints) {
    useGardenAuthoring.setState({ message: 'This lawn has reached its brush point budget.' })
    return
  }
  const flowers =
    stroke.effect === 'more-flowers' && replacement !== 'existing'
      ? [{ species: replacement, share: 1 }]
      : node.flowers
  const flowerDensity =
    stroke.effect === 'more-flowers' && replacement !== 'existing'
      ? Math.max(node.flowerDensity, 1)
      : node.flowerDensity
  const patch = { strokes, flowers, flowerDensity }
  const checked = validateGardenEdit({
    input: { ...node, ...patch },
    nodes: sceneApi.nodes(),
    checkLawnWork: true,
  })
  useGardenAuthoring.setState({ message: checked.error ?? null })
  if (checked.node) sceneApi.update(lawnId, patch as Partial<AnyNode>)
}

export function useGardenController(context: Context) {
  const latest = useRef(context)
  latest.current = context
  const seed = useRef(Math.floor(Math.random() * 10_000))
  const painting = useRef<{
    lawnId: AnyNodeId
    stroke: LawnStroke
    replacement: ReturnType<typeof useGardenAuthoring.getState>['flower']
  } | null>(null)

  useEffect(() => {
    const draft = useGardenAuthoring.getState()
    if (draft.kind !== context.kind || draft.siteId !== context.siteId) {
      useGardenAuthoring.setState({ kind: context.kind, siteId: context.siteId })
      setDraft([])
    }
    return useEditor.subscribe((next, previous) => {
      if (
        (next.tool !== previous.tool || next.mode !== previous.mode) &&
        (next.mode !== 'build' || !next.tool || !isGardenKind(next.tool))
      ) {
        painting.current = null
        pointerView = null
        useGardenAuthoring.setState({ kind: null, siteId: null })
        setDraft([])
      }
    })
  }, [context.kind, context.siteId])

  const finish = () => {
    const current = latest.current
    const { points } = useGardenAuthoring.getState()
    if (points.length < minimum[current.kind]) {
      useGardenAuthoring.setState({ message: `Add at least ${minimum[current.kind]} points.` })
      return
    }
    placeGarden(current, points, seed.current)
  }
  return {
    finish,
    seed: seed.current,
    click(point: PlantingPoint) {
      const current = latest.current
      if (current.kind === 'trees:rock') {
        placeGarden(current, [point], seed.current)
        return
      }
      const { points } = useGardenAuthoring.getState()
      const first = points[0]
      const previous = points[points.length - 1]
      if (previous && samePoint(previous, point)) return
      if (
        first &&
        points.length >= 3 &&
        Math.hypot(first[0] - point[0], first[1] - point[1]) < 0.15
      ) {
        placeGarden(current, points, seed.current, current.kind === 'trees:hedge')
        return
      }
      if (points.length >= maxPoints[current.kind]) {
        useGardenAuthoring.setState({ message: 'Finish this outline before adding more points.' })
        return
      }
      setDraft([...points, point])
    },
    undo() {
      setDraft(useGardenAuthoring.getState().points.slice(0, -1))
    },
    startBrush(point: PlantingPoint) {
      const { sceneApi, siteId } = latest.current
      const state = useGardenAuthoring.getState()
      const nodes = sceneApi.nodes()
      const lawns = Object.values(nodes)
        .filter(
          (node) =>
            node.parentId === siteId &&
            node.visible !== false &&
            (node.type as string) === 'trees:lawn',
        )
        .reverse()
      for (const node of lawns) {
        const parsed = LawnNode.safeParse(node)
        if (!parsed.success || !containsPoint(retainedLawn(parsed.data, nodes).polygons, point))
          continue
        painting.current = {
          lawnId: node.id,
          stroke: {
            points: [point],
            radiusM: state.radius,
            effect: state.effect,
            strength: state.strength,
          },
          replacement: state.flower,
        }
        useGardenAuthoring.setState({ message: null })
        return true
      }
      useGardenAuthoring.setState({ message: 'Start the brush inside a visible lawn.' })
      return false
    },
    moveBrush(point: PlantingPoint) {
      const stroke = painting.current?.stroke
      const last = stroke?.points.at(-1)
      if (!stroke || !last || stroke.points.length >= LAWN_LIMITS.maxStrokePoints) return
      if (
        Math.hypot(point[0] - last[0], point[1] - last[1]) > Math.max(0.025, stroke.radiusM * 0.15)
      ) {
        stroke.points.push(point)
      }
    },
    finishBrush() {
      const stroke = painting.current
      painting.current = null
      if (stroke) commitLawnStroke({ sceneApi: latest.current.sceneApi, ...stroke })
    },
    cancelBrush() {
      const active = Boolean(painting.current)
      painting.current = null
      return active
    },
  }
}

export function useGardenKeys(
  view: '2d' | '3d',
  handlers: {
    finish: () => void
    undo: () => void
    cancel: () => void
    cancelBrush: () => boolean
  },
) {
  const latest = useRef(handlers)
  latest.current = handlers

  useEffect(() => {
    const ownsInput = () => {
      const visible = visibleScene(useEditor.getState())
      return visible === view || (visible === 'split' && view === (pointerView ?? '2d'))
    }
    const cancel = () => {
      if (!ownsInput()) return
      if (latest.current.cancelBrush()) return
      setDraft([])
      latest.current.cancel()
    }
    const key = (event: KeyboardEvent) => {
      if (!ownsInput() || isEditableTarget(event.target)) return
      if (event.key === 'Escape') {
        event.preventDefault()
        markToolCancelConsumed()
        cancel()
        return
      }
      const { kind, mode } = useGardenAuthoring.getState()
      if (kind === 'trees:rock' || (kind === 'trees:lawn' && mode === 'brush')) return
      if (event.key === 'Enter' || event.key === 'Backspace') {
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Enter') latest.current.finish()
        else latest.current.undo()
      }
    }
    window.addEventListener('keydown', key, true)
    emitter.on('tool:cancel', cancel)
    return () => {
      window.removeEventListener('keydown', key, true)
      emitter.off('tool:cancel', cancel)
    }
  }, [view])
}

function isEditableTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(target.closest('input, select, textarea, button, [contenteditable]'))
  )
}

type PointerHandlers = {
  view?: '2d' | '3d'
  project: (event: MouseEvent) => PlantingPoint | null
  onHover: (point: PlantingPoint | null, event?: PointerEvent) => void
  onClick: (point: PlantingPoint, altKey: boolean) => void
  onFinish: () => void
  brush?: Pick<
    ReturnType<typeof useGardenController>,
    'startBrush' | 'moveBrush' | 'finishBrush' | 'cancelBrush'
  >
  isNavigating?: () => boolean
}

export function installGardenInput(element: Element, handlers: PointerHandlers) {
  let stroke: number | null = null
  let press: { x: number; y: number } | null = null
  let space = false
  const consume = (event: Event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const allowed = (event: MouseEvent) =>
    !space &&
    !handlers.isNavigating?.() &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !(event.buttons & 0b110) &&
    !isEditableTarget(event.target)
  const reset = () => {
    stroke = null
    press = null
    handlers.brush?.cancelBrush()
    handlers.onHover(null)
  }
  const pointerDown = (event: Event) => {
    const e = event as PointerEvent
    if (e.button !== 0 || e.isPrimary === false || !allowed(e)) {
      reset()
      return
    }
    const point = handlers.project(e)
    if (!point) return
    if (handlers.view) pointerView = handlers.view
    press = { x: e.clientX, y: e.clientY }
    if (handlers.brush?.startBrush(point)) stroke = e.pointerId
    consume(e)
  }
  const pointerMove = (event: Event) => {
    const e = event as PointerEvent
    if (!allowed(e)) {
      reset()
      return
    }
    const point = handlers.project(e)
    handlers.onHover(point, e)
    if (point && stroke === e.pointerId) handlers.brush?.moveBrush(point)
    if (handlers.brush || handlers.view === '2d') consume(e)
  }
  const pointerUp = (e: PointerEvent) => {
    if (stroke !== e.pointerId) return
    if (allowed(e)) handlers.brush?.finishBrush()
    else handlers.brush?.cancelBrush()
    stroke = null
    consume(e)
  }
  const click = (event: Event) => {
    const e = event as MouseEvent
    if (
      !allowed(e) ||
      e.button !== 0 ||
      !press ||
      Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6
    )
      return
    press = null
    const point = handlers.project(e)
    if (point && !handlers.brush) handlers.onClick(point, e.altKey)
    consume(e)
  }
  const doubleClick = (event: Event) => {
    if (!handlers.brush && allowed(event as MouseEvent)) {
      handlers.onFinish()
      consume(event)
    }
  }
  const key = (event: KeyboardEvent) => {
    if (event.code === 'Space' && !isEditableTarget(event.target)) {
      space = event.type === 'keydown'
      if (space) reset()
    }
  }
  const blur = () => {
    space = false
    reset()
  }
  element.addEventListener('pointerdown', pointerDown, true)
  element.addEventListener('pointermove', pointerMove, true)
  element.addEventListener('pointerleave', reset)
  element.addEventListener('click', click, true)
  element.addEventListener('dblclick', doubleClick, true)
  window.addEventListener('pointerup', pointerUp, true)
  window.addEventListener('pointercancel', reset, true)
  window.addEventListener('keydown', key, true)
  window.addEventListener('keyup', key, true)
  window.addEventListener('blur', blur)
  return () => {
    reset()
    element.removeEventListener('pointerdown', pointerDown, true)
    element.removeEventListener('pointermove', pointerMove, true)
    element.removeEventListener('pointerleave', reset)
    element.removeEventListener('click', click, true)
    element.removeEventListener('dblclick', doubleClick, true)
    window.removeEventListener('pointerup', pointerUp, true)
    window.removeEventListener('pointercancel', reset, true)
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('keyup', key, true)
    window.removeEventListener('blur', blur)
  }
}
