import { describe, expect, test } from 'bun:test'
import type { CaptureStreamPacket } from '@aedifex/core/capture'
import { ColorManagement } from 'three'
import {
  buildPlyPointCloudData,
  buildPointCloudData,
  buildPointCloudPayloadData,
  CapturePointCloudPlyLoader,
} from './layers/point-cloud-layer'

function packet(sequence: number, positions: number[], colors?: number[]): CaptureStreamPacket {
  return {
    protocolVersion: 1,
    sessionId: 'capture_123',
    streamId: 'points',
    generation: 0,
    sequence,
    timestamp: sequence,
    payload: { colors, positions },
  }
}

function storedCloud(format: 'ascii' | 'binary_little_endian' | 'binary_big_endian'): ArrayBuffer {
  const header = `ply\nformat ${format} 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n`
  const encoder = new TextEncoder()
  if (format === 'ascii') {
    return encoder.encode(`${header}2 -3 4 3 128 200\n5 6 7 200 128 3\n`).buffer
  }
  const headerBytes = encoder.encode(header)
  const data = new ArrayBuffer(headerBytes.length + 30)
  const bytes = new Uint8Array(data)
  bytes.set(headerBytes)
  const binary = new DataView(data, headerBytes.length)
  const littleEndian = format === 'binary_little_endian'
  binary.setFloat32(0, 2, littleEndian)
  binary.setFloat32(4, -3, littleEndian)
  binary.setFloat32(8, 4, littleEndian)
  bytes.set([3, 128, 200], headerBytes.length + 12)
  binary.setFloat32(15, 5, littleEndian)
  binary.setFloat32(19, 6, littleEndian)
  binary.setFloat32(23, 7, littleEndian)
  bytes.set([200, 128, 3], headerBytes.length + 27)
  return data
}

describe('buildPointCloudData', () => {
  test('keeps the newest bounded points and normalizes byte colors', () => {
    const data = buildPointCloudData(
      [packet(0, [0, 0, 0], [255, 0, 0]), packet(1, [1, 0, 0, 2, 0, 0], [0, 255, 0, 0, 0, 255])],
      2,
    )

    expect([...data.positions]).toEqual([1, 0, 0, 2, 0, 0])
    expect(data.colors ? [...data.colors] : null).toEqual([0, 1, 0, 0, 0, 1])
  })

  test('renders bounded inline capture points', () => {
    const data = buildPointCloudPayloadData(
      {
        coordinateSystem: 'arkit-world',
        positions: [0, 0, 0, 1, 0, 0, 2, 0, 0],
      },
      2,
    )

    expect([...data.positions]).toEqual([1, 0, 0, 2, 0, 0])
    expect(data.colors).toBeNull()
  })

  test('drops non-finite live packet geometry', () => {
    expect(buildPointCloudData([packet(2, [0, 0, Number.NaN])], 100).positions).toHaveLength(0)
  })
})

describe('stored capture point clouds', () => {
  test.each(['ascii', 'binary_little_endian', 'binary_big_endian'] as const)(
    '%s preserves live vertex colors and caps the rendered cloud',
    (format) => {
      const source = new CapturePointCloudPlyLoader().parse(storedCloud(format))
      const expected = buildPointCloudData([packet(0, [2, -3, 4], [3, 128, 200])], 1)
      expect(buildPlyPointCloudData(source, 1)).toEqual(expected)
      expect(buildPlyPointCloudData(source, 0).positions).toHaveLength(0)
    },
  )

  test('restores color management after a truncated binary file', () => {
    const original = ColorManagement.enabled
    const buffer = storedCloud('binary_little_endian')
    expect(() => new CapturePointCloudPlyLoader().parse(buffer.slice(0, -1))).toThrow()
    expect(ColorManagement.enabled).toBe(original)
  })
})
