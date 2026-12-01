import { downloadLocalSnapshot, type SnapshotCameraData } from '@aedifex/editor'

export async function saveSceneCapture({
  blob,
  cameraData,
  sceneId,
  sceneName,
}: {
  blob: Blob
  cameraData: Pick<
    SnapshotCameraData,
    'captureMode' | 'requestId' | 'resolution' | 'shutterRequestId'
  >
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

  downloadLocalSnapshot({
    blob,
    projectId: sceneId,
    projectName: sceneName,
    requestId: cameraData.shutterRequestId,
    resolution: cameraData.resolution,
  })
}
