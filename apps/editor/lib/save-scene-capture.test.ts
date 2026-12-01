import { afterEach, expect, spyOn, test } from 'bun:test'
import { emitter, type SnapshotSavedEvent } from '@aedifex/core'
import { saveSceneCapture } from './save-scene-capture'

const globals = globalThis as unknown as Record<string, unknown>
const originalDocument = globals.document
const blob = new Blob(['image'], { type: 'image/png' })
const scene = { sceneId: 'scene-1', sceneName: '客厅 / 方案' }

afterEach(() => {
  globals.document = originalDocument
})

test('downloads the manual snapshot before reporting it saved for the open scene', async () => {
  const saved: (SnapshotSavedEvent | undefined)[] = []
  const onSaved = (event: SnapshotSavedEvent | undefined) => saved.push(event)
  const createUrl = spyOn(URL, 'createObjectURL').mockReturnValue('blob:manual-capture')
  const revoke = spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const fetchThumbnail = spyOn(globalThis, 'fetch').mockResolvedValue(new Response())
  const timeout = spyOn(globalThis, 'setTimeout')
  const anchor = {
    href: '',
    download: '',
    click() {
      expect(saved).toEqual([])
      expect(anchor.href).toBe('blob:manual-capture')
      expect(anchor.download).toMatch(/^客厅-方案-snapshot-.*\.png$/)
    },
  }
  const click = spyOn(anchor, 'click')
  globals.document = { createElement: () => anchor }
  emitter.on('snapshot:saved', onSaved)

  try {
    await saveSceneCapture({
      ...scene,
      blob,
      cameraData: {
        captureMode: 'viewport',
        resolution: { w: 1280, h: 720 },
        shutterRequestId: 'shutter-1',
      },
    })
    expect(createUrl).toHaveBeenCalledWith(blob)
    expect(click).toHaveBeenCalledTimes(1)
    expect(fetchThumbnail).not.toHaveBeenCalled()
    expect(saved).toEqual([
      {
        projectId: scene.sceneId,
        id: 'blob:manual-capture',
        requestId: 'shutter-1',
        url: 'blob:manual-capture',
        width: 1280,
        height: 720,
      },
    ])
    const release = timeout.mock.calls.find(([, delay]) => delay === 60_000)
    expect(release).toBeDefined()
    expect(revoke).not.toHaveBeenCalled()
    release?.[0]()
    expect(revoke).toHaveBeenCalledWith('blob:manual-capture')
  } finally {
    for (const [index, [, delay]] of timeout.mock.calls.entries()) {
      if (delay === 60_000) clearTimeout(timeout.mock.results[index]?.value)
    }
    emitter.off('snapshot:saved', onSaved)
    timeout.mockRestore()
    fetchThumbnail.mockRestore()
    revoke.mockRestore()
    createUrl.mockRestore()
  }
})

test('uploads background thumbnails and leaves correlated programmatic captures alone', async () => {
  const fetchThumbnail = spyOn(globalThis, 'fetch').mockResolvedValue(new Response())
  const createUrl = spyOn(URL, 'createObjectURL')
  try {
    await saveSceneCapture({ ...scene, blob, cameraData: {} })
    await saveSceneCapture({
      ...scene,
      blob,
      cameraData: { requestId: 'programmatic', captureMode: 'standard' },
    })
    expect(fetchThumbnail).toHaveBeenCalledTimes(1)
    expect(fetchThumbnail).toHaveBeenCalledWith('/api/scenes/scene-1/thumbnail', {
      method: 'POST',
      headers: { 'Content-Type': 'image/webp' },
      body: blob,
    })
    expect(createUrl).not.toHaveBeenCalled()
  } finally {
    createUrl.mockRestore()
    fetchThumbnail.mockRestore()
  }
})
