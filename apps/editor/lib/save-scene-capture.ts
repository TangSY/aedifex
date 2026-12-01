import { emitter } from '@aedifex/core'
import { downloadLocalFile, type SnapshotCameraData } from '@aedifex/editor'

const SNAPSHOT_URL_LIFETIME_MS = 60_000

export async function saveSceneCapture({
  blob,
  cameraData,
  sceneId,
  sceneName,
}: {
  blob: Blob
  cameraData: Pick<SnapshotCameraData, 'captureMode' | 'requestId' | 'resolution'>
  sceneId: string
  sceneName: string
}) {
  if (cameraData.requestId) return
  if (!cameraData.captureMode) {
    await fetch(`/api/scenes/${sceneId}/thumbnail`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/webp' },
      body: blob,
    }).catch(() => {})
    return
  }

  const name = Array.from(sceneName.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, ''))
    .slice(0, 50)
    .join('')
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp'
  const url = downloadLocalFile({
    blob,
    name: `${name || 'aedifex'}-snapshot-${timestamp}.${extension}`,
    retainUrlMs: SNAPSHOT_URL_LIFETIME_MS,
  })
  emitter.emit('snapshot:saved', {
    projectId: sceneId,
    id: url,
    url,
    width: cameraData.resolution?.w ?? 0,
    height: cameraData.resolution?.h ?? 0,
  })
}
