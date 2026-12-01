import { emitter, getProjectFileSink, type ProjectFileSink } from '@aedifex/core'

const SNAPSHOT_URL_LIFETIME_MS = 60_000

/** Persist before reporting a successful download; a failed save is shown by the export UI. */
export async function downloadProjectFile(
  blob: Blob,
  name: string,
  sink: ProjectFileSink | null = getProjectFileSink(),
) {
  await sink?.({ blob, name })
  if (typeof document === 'undefined') return
  downloadLocalFile({ blob, name })
}

export function downloadLocalFile({
  blob,
  name,
  retainUrlMs = 0,
}: {
  blob: Blob
  name: string
  retainUrlMs?: number
}): string {
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = name
    anchor.click()
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
  setTimeout(() => URL.revokeObjectURL(url), retainUrlMs)
  return url
}

export function downloadLocalSnapshot({
  blob,
  projectId,
  projectName,
  requestId,
  resolution,
}: {
  blob: Blob
  projectId: string
  projectName: string
  requestId?: string
  resolution?: { w: number; h: number }
}) {
  const name = Array.from(
    projectName.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, ''),
  )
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
    ...(requestId && { requestId }),
    projectId,
    id: url,
    url,
    width: resolution?.w ?? 0,
    height: resolution?.h ?? 0,
  })
}
