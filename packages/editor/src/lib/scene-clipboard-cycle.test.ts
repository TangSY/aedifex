import { expect, spyOn, test } from 'bun:test'
import { BuildingNode, LevelNode, useScene, WallNode } from '@aedifex/core'
import { copySelectedNodesToEditorClipboard, getEditorClipboardSnapshot } from './scene-clipboard'

test('a repeated ancestor above the level does not block copying a wall', () => {
  const building = BuildingNode.parse({})
  const level = LevelNode.parse({ parentId: building.id })
  const wall = WallNode.parse({ parentId: level.id, start: [0, 0], end: [2, 0] })
  let reads = 0
  const nodes = {
    [wall.id]: wall,
    [level.id]: level,
    [building.id]: {
      ...building,
      get parentId() {
        if (++reads > 4) throw new Error('Repeated level lookup')
        return level.id
      },
    },
  }
  const snapshot = { ...useScene.getState(), nodes }
  const read = spyOn(useScene, 'getState').mockReturnValue(snapshot)
  try {
    expect(copySelectedNodesToEditorClipboard([wall.id])).toBe(true)
    expect(getEditorClipboardSnapshot()?.rootIds).toEqual([wall.id])
    expect(reads).toBe(1)
  } finally {
    read.mockRestore()
  }
})
