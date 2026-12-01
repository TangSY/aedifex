'use client'

import { levelFrame, siteFrame } from '@aedifex/core'
import type { PlantingPoint } from '@aedifex/core/schema/nature'
import { type GardenKind, isGardenKind } from '@aedifex/core/schema/nature'
import {
  type FloorplanToolContext,
  useDrawingView,
  useEditor,
  useFloorplanDraftPreview,
  visibleScene,
} from '@aedifex/editor'
import { useEffect, useRef, useState } from 'react'
import { installGardenInput, useGardenController, useGardenKeys } from './authoring'
import { useGardenAuthoring } from './authoring-store'
import { snapGardenPoint } from './movement'
import { gardenSiteFrame, rockFootprintAt } from './placement'

function GardenPlan({ kind, context }: { kind: GardenKind; context: FloorplanToolContext }) {
  const groupRef = useRef<SVGGElement>(null)
  const drawingType = useDrawingView((state) => state.drawingType)
  const frame = gardenSiteFrame(context.sceneApi.nodes(), context.activeLevelId)
  const building = drawingType === 'site-plan' ? null : frame.building
  const points = useGardenAuthoring((state) => state.points)
  const message = useGardenAuthoring((state) => state.message)
  const mode = useGardenAuthoring((state) => state.mode)
  const radius = useGardenAuthoring((state) => state.radius)
  const [hover, setHover] = useState<PlantingPoint | null>(null)
  const brush = kind === 'trees:lawn' && mode === 'brush'
  const controller = useGardenController({
    ...context,
    kind,
    siteId: frame.site?.id ?? null,
    defaults: context.toolDefaults,
  })
  const latest = useRef(controller)
  latest.current = controller
  useGardenKeys('2d', { ...controller, cancel: context.finishTool })

  useEffect(() => {
    const group = groupRef.current
    const svg = group?.ownerSVGElement
    if (!svg || !group) return
    const toSite = siteFrame(building)
    const toPlan = levelFrame(building)
    return installGardenInput(svg, {
      view: '2d',
      project(event) {
        const matrix = group.getScreenCTM()
        if (!matrix) return null
        const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
        return [...toSite(p.x, p.y)]
      },
      onHover(point, event) {
        const landed: PlantingPoint | null =
          point && !brush ? snapGardenPoint(point, event?.altKey) : point
        setHover(landed)
        const preview = useFloorplanDraftPreview.getState()
        preview.setCursorPoint(landed ? [...toPlan(...landed)] : null)
        const rect = svg.getBoundingClientRect()
        preview.setCursorPosition(
          event ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : null,
        )
      },
      onClick: (point, altKey) => latest.current.click(snapGardenPoint(point, altKey)),
      onFinish: () => {
        if (kind !== 'trees:rock') latest.current.finish()
      },
      brush: brush
        ? {
            startBrush: (point) => latest.current.startBrush(point),
            moveBrush: (point) => latest.current.moveBrush(point),
            finishBrush: () => latest.current.finishBrush(),
            cancelBrush: () => latest.current.cancelBrush(),
          }
        : undefined,
      isNavigating: () => visibleScene(useEditor.getState()) === '3d',
    })
  }, [building, kind, brush])

  const toPlan = levelFrame(building)
  const coordinates = (list: PlantingPoint[]) =>
    list.map((point) => toPlan(...point).join(',')).join(' ')
  let draft = hover ? [...points, hover] : points
  if (kind === 'trees:rock') draft = hover ? rockFootprintAt(hover) : []
  const cursor = hover ? toPlan(...hover) : null
  const status = cursor ?? (points[0] ? toPlan(...points[0]) : null)
  const color = message ? '#e5484d' : '#489b73'
  const line = {
    points: coordinates(draft),
    stroke: color,
    vectorEffect: 'non-scaling-stroke' as const,
    strokeWidth: 2,
  }
  return (
    <g pointerEvents="none" ref={groupRef}>
      {brush ? (
        cursor && (
          <circle
            cx={cursor[0]}
            cy={cursor[1]}
            r={radius}
            fill={color}
            fillOpacity={0.16}
            stroke={color}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        )
      ) : (
        <>
          {kind === 'trees:hedge' || draft.length < 3 ? (
            <polyline {...line} fill="none" />
          ) : (
            <polygon {...line} fill={color} fillOpacity={0.16} />
          )}
          {points.map((point, index) => {
            const [x, z] = toPlan(...point)
            return <circle key={index} cx={x} cy={z} r={0.06} fill={color} />
          })}
        </>
      )}
      {message && status && (
        <text x={status[0]} y={status[1] - 0.25} fill={color} fontSize={0.18}>
          {message}
        </text>
      )}
    </g>
  )
}

export default function GardenPlanTool(context: FloorplanToolContext) {
  const tool = useEditor((state) => state.tool)
  return tool && isGardenKind(tool) ? <GardenPlan key={tool} kind={tool} context={context} /> : null
}
