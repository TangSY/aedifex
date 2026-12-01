'use client'

import { AssetAccessError, getClientAssetPolicy, subscribeClientAssetPolicy } from '@aedifex/core'
import type { CaptureStreamPacket } from '@aedifex/core/capture'
import { useLoader } from '@react-three/fiber'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { BufferGeometry, ColorManagement, Float32BufferAttribute } from 'three'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'
import { retainResourceFailure } from '../../lib/resource-failures'
import { rewriteLoopbackAssetUrl } from '../asset-url'
import { readGuardedCaptureArtifact } from '../read-guarded-artifact'

export type PointCloudData = {
  colors: Float32Array | null
  positions: Float32Array
}

export class CapturePointCloudPlyLoader extends PLYLoader {
  override parse(data: ArrayBuffer | string): BufferGeometry {
    // Live capture uploads the original RGB values. PLYLoader normally converts
    // and requantizes byte colors, so retain the source values for this synchronous parse.
    const colorManagementEnabled = ColorManagement.enabled
    ColorManagement.enabled = false
    try {
      return super.parse(data)
    } finally {
      ColorManagement.enabled = colorManagementEnabled
    }
  }
}

type PlyPointCloudProps = {
  maxPoints: number
  pointSize: number
  sourceUrl?: string
  url: string
}

export function CapturePointCloudLayer({
  artifactUrl,
  artifactSourceUrl,
  inline,
  maxPoints = 250_000,
  packets = [],
  pointSize = 0.012,
}: {
  artifactUrl?: string
  artifactSourceUrl?: string
  inline?: unknown
  maxPoints?: number
  packets?: readonly CaptureStreamPacket[]
  pointSize?: number
}) {
  const liveData = useMemo(() => buildPointCloudData(packets, maxPoints), [maxPoints, packets])
  const inlineData = useMemo(
    () => buildPointCloudPayloadData(inline, maxPoints),
    [inline, maxPoints],
  )
  if (liveData.positions.length > 0) {
    return <PointCloudDataLayer data={liveData} pointSize={pointSize} />
  }
  if (inlineData.positions.length > 0) {
    return <PointCloudDataLayer data={inlineData} pointSize={pointSize} />
  }
  return artifactUrl ? (
    <PlyPointCloud
      maxPoints={maxPoints}
      pointSize={pointSize}
      sourceUrl={artifactSourceUrl}
      url={artifactUrl}
    />
  ) : null
}

function PlyPointCloud(props: PlyPointCloudProps) {
  const policy = useSyncExternalStore(
    subscribeClientAssetPolicy,
    getClientAssetPolicy,
    getClientAssetPolicy,
  )
  if (policy.origins !== null) {
    return <GuardedPlyPointCloud {...props} />
  }
  return <UnrestrictedPlyPointCloud {...props} />
}

function UnrestrictedPlyPointCloud({ maxPoints, pointSize, url }: PlyPointCloudProps) {
  const source = useLoader(CapturePointCloudPlyLoader, rewriteLoopbackAssetUrl(url))
  return <PlyGeometry geometry={source} maxPoints={maxPoints} pointSize={pointSize} />
}

function GuardedPlyPointCloud({ maxPoints, pointSize, sourceUrl, url }: PlyPointCloudProps) {
  const policy = useSyncExternalStore(
    subscribeClientAssetPolicy,
    getClientAssetPolicy,
    getClientAssetPolicy,
  )
  const resolvedUrl = rewriteLoopbackAssetUrl(url)
  const key = `${policy.version}:${sourceUrl ?? ''}:${resolvedUrl}`
  const [result, setResult] = useState<{
    key: string
    geometry?: BufferGeometry
    error?: Error
    unavailable?: boolean
  } | null>(null)
  useEffect(() => {
    if (policy.origins === null) return
    const controller = new AbortController()
    const unsubscribe = subscribeClientAssetPolicy(() => controller.abort())
    if (getClientAssetPolicy().version !== policy.version) controller.abort()
    let geometry: BufferGeometry | undefined
    void readGuardedCaptureArtifact({
      sourceUrl,
      resolvedUrl,
      documentUrl: window.location.href,
      origins: policy.origins,
      signal: controller.signal,
      maxBytes: 256 * 1024 * 1024,
    })
      .then((bytes) => {
        if (controller.signal.aborted) return
        geometry = new CapturePointCloudPlyLoader().parse(bytes.buffer as ArrayBuffer)
        if (!controller.signal.aborted) setResult({ key, geometry })
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            error: cause instanceof Error ? cause : new Error('Could not load point cloud.'),
            unavailable: cause instanceof AssetAccessError,
          })
      })
    return () => {
      controller.abort()
      unsubscribe()
      geometry?.dispose()
    }
  }, [key, policy, resolvedUrl, sourceUrl])
  useEffect(() => {
    if (result?.key !== key || !result.unavailable) return
    return retainResourceFailure(`capture:${sourceUrl ?? resolvedUrl}`)
  }, [key, resolvedUrl, result, sourceUrl])
  if (!result || result.key !== key || result.unavailable) return null
  if (result.error) throw result.error
  return result.geometry ? (
    <PlyGeometry geometry={result.geometry} maxPoints={maxPoints} pointSize={pointSize} />
  ) : null
}

function PlyGeometry({
  geometry,
  maxPoints,
  pointSize,
}: {
  geometry: BufferGeometry
  maxPoints: number
  pointSize: number
}) {
  const data = useMemo(() => buildPlyPointCloudData(geometry, maxPoints), [geometry, maxPoints])
  return data.positions.length > 0 ? (
    <PointCloudDataLayer data={data} pointSize={pointSize} />
  ) : null
}

export function buildPlyPointCloudData(
  geometry: BufferGeometry,
  maxPoints: number,
): PointCloudData {
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color')
  const keep = Math.min(position?.count ?? 0, pointLimit(maxPoints))
  const positions = new Float32Array(keep * 3)
  const colors = color && keep > 0 ? new Float32Array(keep * 3) : null
  for (let index = 0; index < keep; index++) {
    const offset = index * 3
    positions[offset] = position.getX(index)
    positions[offset + 1] = position.getY(index)
    positions[offset + 2] = position.getZ(index)
    if (colors && color) {
      colors[offset] = color.getX(index)
      colors[offset + 1] = color.getY(index)
      colors[offset + 2] = color.getZ(index)
    }
  }
  return { colors, positions }
}

function PointCloudDataLayer({ data, pointSize }: { data: PointCloudData; pointSize: number }) {
  const geometry = useMemo(() => {
    const next = new BufferGeometry()
    next.setAttribute('position', new Float32BufferAttribute(data.positions, 3))
    if (data.colors) next.setAttribute('color', new Float32BufferAttribute(data.colors, 3))
    next.computeBoundingSphere()
    return next
  }, [data])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <points frustumCulled={false} geometry={geometry}>
      <pointsMaterial
        color={data.colors ? undefined : '#8fb8d8'}
        size={pointSize}
        sizeAttenuation
        vertexColors={Boolean(data.colors)}
      />
    </points>
  )
}

export function buildPointCloudData(
  packets: readonly CaptureStreamPacket[],
  maxPoints: number,
): PointCloudData {
  const limit = pointLimit(maxPoints)
  const chunks: Array<{ colors: number[] | null; positions: number[] }> = []
  let pointCount = 0
  let allHaveColors = true

  for (let index = packets.length - 1; index >= 0 && pointCount < limit; index -= 1) {
    const parsed = parsePointPayload(packets[index]?.payload)
    if (!parsed) continue
    const availablePoints = Math.floor(parsed.positions.length / 3)
    const keepPoints = Math.min(availablePoints, limit - pointCount)
    if (keepPoints <= 0) continue
    const start = (availablePoints - keepPoints) * 3
    chunks.unshift({
      colors: parsed.colors?.slice(start) ?? null,
      positions: parsed.positions.slice(start),
    })
    pointCount += keepPoints
    allHaveColors &&= parsed.colors !== null
  }

  const positions = new Float32Array(pointCount * 3)
  const colors = allHaveColors && pointCount > 0 ? new Float32Array(pointCount * 3) : null
  let offset = 0
  for (const chunk of chunks) {
    positions.set(chunk.positions, offset)
    if (colors && chunk.colors) colors.set(normalizeColors(chunk.colors), offset)
    offset += chunk.positions.length
  }
  return { colors, positions }
}

export function buildPointCloudPayloadData(value: unknown, maxPoints: number): PointCloudData {
  const parsed = parsePointPayload(value)
  if (!parsed) return { colors: null, positions: new Float32Array() }

  const availablePoints = Math.floor(parsed.positions.length / 3)
  const keepPoints = Math.min(availablePoints, pointLimit(maxPoints))
  const start = (availablePoints - keepPoints) * 3
  const positions = new Float32Array(parsed.positions.slice(start))
  const colors = parsed.colors
    ? new Float32Array(normalizeColors(parsed.colors.slice(start)))
    : null
  return { colors, positions }
}

function pointLimit(maxPoints: number): number {
  return maxPoints > 0 ? Math.floor(maxPoints) : 0
}

function parsePointPayload(
  value: unknown,
): { colors: number[] | null; positions: number[] } | null {
  if (!(value && typeof value === 'object')) return null
  const payload = value as { colors?: unknown; positions?: unknown }
  const positions = numericArray(payload.positions)
  if (!(positions && positions.length >= 3 && positions.length % 3 === 0)) return null
  const colors = numericArray(payload.colors)
  return {
    colors: colors && colors.length === positions.length ? colors : null,
    positions,
  }
}

function numericArray(value: unknown): number[] | null {
  if (Array.isArray(value) && value.every((entry) => Number.isFinite(entry))) return value
  if (ArrayBuffer.isView(value)) {
    const entries = Array.from(value as unknown as ArrayLike<number>)
    return entries.every(Number.isFinite) ? entries : null
  }
  return null
}

function normalizeColors(colors: number[]): number[] {
  const divisor = colors.some((value) => value > 1) ? 255 : 1
  return colors.map((value) => Math.min(1, Math.max(0, value / divisor)))
}
