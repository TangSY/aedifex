import { getProjectFileSink, type ProjectFileSink } from '@aedifex/core'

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
