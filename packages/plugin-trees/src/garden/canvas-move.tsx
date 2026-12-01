'use client'

import { type AnyNodeId, emitter, type SceneApi } from '@aedifex/core'
import type { GardenNode } from '@aedifex/core/schema/nature'
import { markToolCancelConsumed, triggerSFX, useEditor, visibleScene } from '@aedifex/editor'
import { useViewer } from '@aedifex/viewer'
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { installGardenInput } from './authoring'
import { siteGardenGround, terrainGround } from './ground'
import { snapGardenPoint, startGardenEdit, translateGardenNode } from './movement'
import { gardenPointerGround } from './pointer-ground'

export default function GardenCanvasMove({
  node,
  sceneApi,
}: {
  node: GardenNode
  sceneApi: SceneApi
}) {
  const { camera, gl } = useThree()
  useEffect(() => {
    const edit = startGardenEdit(node, sceneApi)
    const nodes = sceneApi.nodes()
    const parent = node.parentId ? nodes[node.parentId as AnyNodeId] : undefined
    const site = parent?.type === 'site' ? parent : null
    if (!site) return
    const ground =
      node.type === 'trees:lawn' || node.type === 'trees:rock'
        ? terrainGround(site)
        : siteGardenGround({ site, nodes })
    const canvas = gl.domElement
    const close = () => useEditor.getState().setMovingNode(null)
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || visibleScene(useEditor.getState()) === '2d') return
      event.preventDefault()
      markToolCancelConsumed()
      close()
    }
    window.addEventListener('keydown', keydown, true)
    emitter.on('tool:cancel', close)
    const stop = installGardenInput(canvas, {
      project: (event) => gardenPointerGround({ event, camera, canvas, site, ground }),
      onHover: (point, event) => {
        if (point)
          edit.preview(translateGardenNode({ node, to: snapGardenPoint(point, event?.altKey) }))
      },
      onClick: (point, altKey) => {
        edit.preview(translateGardenNode({ node, to: snapGardenPoint(point, altKey) }))
        if (!edit.canCommit()) return
        edit.commit()
        triggerSFX('sfx:item-place')
        close()
      },
      onFinish: () => {},
      isNavigating: () =>
        visibleScene(useEditor.getState()) === '2d' || useViewer.getState().cameraDragging,
    })
    return () => {
      stop()
      edit.clear()
      emitter.off('tool:cancel', close)
      window.removeEventListener('keydown', keydown, true)
    }
  }, [node, sceneApi, camera, gl])
  return null
}
