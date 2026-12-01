'use client'

import { type AnyNodeId, emitter, useLiveTerrain } from '@aedifex/core'
import type { PlantingPoint } from '@aedifex/core/schema/nature'
import { GardenNode } from '@aedifex/core/schema/nature'
import {
  beginGesture,
  boundaryReshapeScope,
  EDITOR_LAYER,
  type GestureHandle,
  isTypingTarget,
  markToolCancelConsumed,
  PolygonEditor,
  type SelectionAffordanceProps,
  useEditor,
  useInteractionScope,
  visibleScene,
} from '@aedifex/editor'
import { createPortal, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useRef, useState } from 'react'
import { gardenAnchor, gardenOutline } from './floorplan'
import { terrainGround } from './ground'
import { gardenBoundaryPatch, snapGardenPoint, startGardenEdit } from './movement'
import { gardenPointerGround } from './pointer-ground'

type BoundaryNode = Extract<GardenNode, { type: 'trees:lawn' | 'trees:rock' }>

function GardenBoundary({
  node,
  sceneApi,
}: {
  node: BoundaryNode
  sceneApi: SelectionAffordanceProps['sceneApi']
}) {
  const { camera, gl, scene } = useThree()
  const gesture = useRef<GestureHandle | null>(null)
  const edit = useRef<ReturnType<typeof startGardenEdit> | null>(null)
  const epoch = useRef(0)
  const [generation, setGeneration] = useState(0)
  const mounted = useRef(false)
  const storedSite = node.parentId ? sceneApi.nodes()[node.parentId as AnyNodeId] : undefined
  const site = storedSite?.type === 'site' ? storedSite : null
  useLiveTerrain((state) => (site ? state.fieldOf(site.id) : undefined))
  const ground = terrainGround(site)
  const anchorY = ground.heightAt(...gardenAnchor(node))

  const cancel = useCallback(() => {
    if (!gesture.current?.active) return
    markToolCancelConsumed()
    gesture.current.cancel()
  }, [])

  useEffect(() => {
    mounted.current = true
    setGeneration(epoch.current)
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isTypingTarget(event.target) || !gesture.current?.active) return
      event.preventDefault()
      event.stopImmediatePropagation()
      cancel()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointercancel', cancel, true)
    emitter.on('tool:cancel', cancel)
    return () => {
      mounted.current = false
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointercancel', cancel, true)
      emitter.off('tool:cancel', cancel)
      epoch.current += 1
      gesture.current?.cancel('unmount')
      edit.current?.clear()
    }
  }, [cancel])

  const start = () => {
    if (!mounted.current || generation !== epoch.current) return
    const session = startGardenEdit(node, sceneApi)
    edit.current = session
    gesture.current = beginGesture({
      kind: 'garden-boundary',
      scope: boundaryReshapeScope(node.id),
      stale: () => !sceneApi.get(node.id as unknown as AnyNodeId),
      onCancel: (reason) => {
        session.clear()
        edit.current = null
        epoch.current += 1
        if (reason !== 'unmount') setGeneration(epoch.current)
      },
    })
    gesture.current.trackOverride(node.id)
  }
  const preview = (points: ReadonlyArray<readonly [number, number]> | null) => {
    if (!mounted.current || generation !== epoch.current) return
    if (points)
      edit.current?.preview(
        gardenBoundaryPatch(
          node,
          points.map(([x, z]) => [x, z]),
        ),
      )
    else edit.current?.clear()
  }
  const commit = (points: PlantingPoint[]) => {
    if (!mounted.current || generation !== epoch.current) return
    const session = edit.current ?? startGardenEdit(node, sceneApi)
    session.preview(gardenBoundaryPatch(node, points))
    if (gesture.current?.active) gesture.current.finish(session.commit)
    else session.commit()
    edit.current = null
  }

  const drawHandle = (
    {
      point,
      radius,
      handleProps,
      isHovered,
    }: Parameters<NonNullable<React.ComponentProps<typeof PolygonEditor>['renderVertexHandle']>>[0],
    color: string,
  ) => (
    <mesh
      {...handleProps}
      layers={EDITOR_LAYER}
      position={[point[0], ground.heightAt(...point) - anchorY + 0.05, point[1]]}
    >
      <sphereGeometry args={[isHovered ? radius * 1.35 : radius, 12, 8]} />
      <meshBasicMaterial color={isHovered ? '#c7aafa' : color} depthTest={false} />
    </mesh>
  )

  return createPortal(
    <group position={[0, anchorY, 0]} userData={{ pascalExport: 'strip' }}>
      <PolygonEditor
        allowEdgeMove
        color="#8b5cf6"
        key={generation}
        minVertices={3}
        onDragStart={start}
        onPolygonChange={commit}
        onPolygonPreview={preview}
        polygon={gardenOutline(node)}
        renderVertexHandle={(props) => drawHandle(props, '#8b5cf6')}
        renderMidpointHandle={(props) =>
          drawHandle({ ...props, canDelete: false, isDragging: false }, '#6387da')
        }
        resolvePlanPoint={({ rawPoint, nativeEvent }) => {
          const projected = nativeEvent
            ? gardenPointerGround({
                event: nativeEvent,
                camera,
                canvas: gl.domElement,
                site,
                ground,
              })
            : null
          return snapGardenPoint(projected ?? rawPoint, nativeEvent?.altKey)
        }}
        showBorderLine={false}
        surfaceHeight={0.02}
      />
    </group>,
    scene,
  )
}

export default function GardenSelection({ node, readOnly, sceneApi }: SelectionAffordanceProps) {
  const mode = useEditor((state) => state.mode)
  const view = useEditor(visibleScene)
  const allowed = useInteractionScope(
    ({ scope }) =>
      scope.kind === 'idle' ||
      (scope.kind === 'reshaping' &&
        scope.reshape === 'boundary' &&
        scope.driver === 'tool' &&
        scope.nodeId === node.id),
  )
  if (readOnly || mode !== 'select' || (view !== 'split' && view !== '3d') || !allowed) return null
  const result = GardenNode.safeParse(node)
  if (!result.success || (result.data.type !== 'trees:lawn' && result.data.type !== 'trees:rock'))
    return null
  return <GardenBoundary key={node.id} node={result.data} sceneApi={sceneApi} />
}
