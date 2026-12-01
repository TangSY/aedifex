'use client'

import { type AnyNode, type SceneApi, useLiveTerrain } from '@aedifex/core'
import { isGardenKind } from '@aedifex/core/schema/nature'
import { useEffect } from 'react'

const supportKinds = new Set([
  'site',
  'building',
  'level',
  'slab',
  'wall',
  'separator',
  'zone',
  'item',
  'ceiling',
  'trees:planting',
])

function siteOf(
  node: AnyNode | undefined,
  nodes: Readonly<Record<string, AnyNode>>,
): string | undefined {
  const seen = new Set<string>()
  let cursor = node
  while (cursor && !seen.has(cursor.id)) {
    if (cursor.type === 'site') return cursor.id
    seen.add(cursor.id)
    cursor = cursor.parentId ? nodes[cursor.parentId] : undefined
  }
}

export default function GardenSiteSystem({ sceneApi }: { sceneApi: SceneApi }) {
  useEffect(() => {
    const mark = (sites: Set<string>) => {
      if (!sites.size) return
      for (const node of Object.values(sceneApi.nodes())) {
        if (isGardenKind(node.type) && node.parentId && sites.has(node.parentId)) {
          sceneApi.markDirty(node.id)
        }
      }
    }
    const stopScene = sceneApi.subscribeNodes?.((next, previous, ids) => {
      const sites = new Set<string>()
      for (const id of ids) {
        for (const nodes of [next, previous]) {
          const node = nodes[id]
          if (!node || !supportKinds.has(node.type)) continue
          const siteId = siteOf(node, nodes)
          if (siteId) sites.add(siteId)
        }
      }
      mark(sites)
    })
    const stopTerrain = useLiveTerrain.subscribe((next, previous) => {
      const ids = new Set([
        ...next.strokes.keys(),
        ...previous.strokes.keys(),
        ...next.remoteStrokes.keys(),
        ...previous.remoteStrokes.keys(),
      ])
      mark(
        new Set(
          [...ids].filter(
            (id) =>
              next.strokes.get(id) !== previous.strokes.get(id) ||
              next.remoteStrokes.get(id) !== previous.remoteStrokes.get(id),
          ),
        ),
      )
    })
    return () => {
      stopScene?.()
      stopTerrain()
    }
  }, [sceneApi])
  return null
}
