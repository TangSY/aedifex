// A stored run can span an entire site. Thin the repeated detail, never the run itself.
const MAX_STRAPS = 1000

export function rainwaterStrapLayout({
  length,
  spacing,
  alignment,
}: {
  length: number
  spacing: number
  alignment: 'ends' | 'centered'
}) {
  if (!(length > 0 && Number.isFinite(length))) return { count: 0, stride: 0 }
  const pitch = Math.max(0.2, spacing)
  const intervals = Math.floor(length / pitch)
  if (alignment === 'centered') {
    // Plan ticks sit half a pitch inside the span. Keep the original pitch until capped.
    return intervals > MAX_STRAPS
      ? { count: MAX_STRAPS, stride: length / MAX_STRAPS }
      : { count: Math.max(1, intervals), stride: pitch }
  }
  const count = Math.min(intervals + 1, MAX_STRAPS)
  return { count, stride: count > 1 ? length / (count - 1) : 0 }
}
