const QUIET_MS = 1000
const MAX_DELAY_MS = 3000

/** A finished snapshot needs no per-frame registry reads. With a stalled asset,
 * rebuild only once per change, even if the queue never empties. */
export function watchColliderBuilds({
  count,
  mounted,
}: {
  count: () => number
  mounted: () => boolean
}) {
  let pending = count()
  if (!pending) return null
  let ready = mounted()
  let deadline = Infinity
  let quietUntil = Infinity
  return (now: number) => {
    const next = count()
    if (!next) return true
    const root = mounted()
    // Before mount the queue reports a sentinel 1, also a valid count after mount.
    if (next !== pending || root !== ready) {
      pending = next
      ready = root
      deadline = Math.min(deadline, now + MAX_DELAY_MS)
      quietUntil = now + QUIET_MS
    }
    return ready && (now >= quietUntil || now >= deadline)
  }
}
