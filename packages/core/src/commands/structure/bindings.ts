import type { AnyNode, AnyNodeId, ColumnNode, LevelNode } from '../../schema'
import { generateId, StructuralGridNode, WallNode } from '../../schema'
import { metadataRecord } from '../../utils/metadata-record'
import { areSemanticValuesEqual } from '../../utils/semantic-equal'
import type { NodeChange, Point, StructureNodes } from './shared'

type Span = WallNode | StructuralGridNode
type Member = Span | ColumnNode
type Link = { group: string } | { axes: string[]; fraction: number }
const KEY = 'aedifexStructureV1'
const EPSILON = 1e-9

function linkPatch(node: Member, link?: Link) {
  const metadata = { ...metadataRecord(node.metadata) }
  if (link) metadata[KEY] = { ...link, owner: node.id, level: node.parentId }
  else delete metadata[KEY]
  return { metadata }
}

export function structureLink(node: Member): Link | null {
  const data = metadataRecord(metadataRecord(node.metadata)[KEY])
  // A legacy copy may carry metadata verbatim. It must never drive the original.
  if (data.owner !== node.id || data.level !== node.parentId) return null
  const { axes, fraction, group } = data
  if (node.type !== 'column') return typeof group === 'string' && group ? { group } : null
  if (
    !Array.isArray(axes) ||
    ![1, 2].includes(axes.length) ||
    !axes.every((id) => typeof id === 'string') ||
    typeof fraction !== 'number' ||
    !(fraction >= 0 && fraction <= 1)
  )
    return null
  return { axes, fraction }
}

export function canLinkStructure(node: Member) {
  const meta = metadataRecord(node.metadata)
  if (meta !== node.metadata) return false
  const owner = metadataRecord(meta[KEY]).owner
  if (KEY in meta && !(typeof owner === 'string' && owner !== node.id)) return false
  if (node.type === 'column') return meta.managedByLeanTo === undefined
  if (node.type === 'wall')
    return !node.topProfile && !node.endHeightOffset && node.wallType !== 'curtain'
  return Math.hypot(node.start[0] - node.end[0], node.start[1] - node.end[1]) >= 0.001
}

function buildingOf(nodes: StructureNodes, node: Member) {
  const level = node.parentId && nodes[node.parentId]
  const building = level && level.type === 'level' && level.parentId && nodes[level.parentId]
  return building && building.type === 'building' ? building.id : null
}

export function structureLevels(nodes: StructureNodes, node: Span) {
  const building = buildingOf(nodes, node)
  if (!building) return []
  return Object.values(nodes)
    .filter((n): n is LevelNode => n.type === 'level' && n.parentId === building)
    .sort((a, b) => a.level - b.level)
}

function sharedWallShape(wall: WallNode) {
  const { start, end, curveOffset, justification, thickness, assembly } = wall
  return { start, end, curveOffset, justification, thickness, assembly }
}

function sharedAxisShape(axis: StructuralGridNode) {
  const { start, end, label, showStartBubble, showEndBubble } = axis
  return { start, end, label, showStartBubble, showEndBubble }
}

function sameSegment(a: Span, b: Span) {
  const near = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.001
  return (
    (near(a.start, b.start) && near(a.end, b.end)) || (near(a.start, b.end) && near(a.end, b.start))
  )
}

// Each level owns real geometry so old readers, schedules and room extraction see the same slices.
export function planStructureSpan(
  nodes: StructureNodes,
  input: { id: string; topId?: string },
): NodeChange[] {
  const node = nodes[input.id]
  if (!node || (node.type !== 'wall' && node.type !== 'structural-grid') || !canLinkStructure(node))
    return []
  const levels = structureLevels(nodes, node)
  const base = levels.findIndex((level) => level.id === node.parentId)
  const top = levels.findIndex((level) => level.id === input.topId)
  if (base < 0 || (node.type === 'wall' && top <= base)) return []
  const targets =
    node.type === 'wall'
      ? levels.slice(base + 1, top + 1)
      : levels.filter((level) => level.id !== node.parentId)
  if (!targets.length) return []
  const targetIds = new Set<string>(targets.map((level) => level.id))
  if (
    Object.values(nodes).some(
      (other) =>
        other.type === node.type &&
        other.parentId &&
        targetIds.has(other.parentId) &&
        sameSegment(node, other),
    )
  )
    return []
  const link = { group: generateId('span') }
  const changes: NodeChange[] = [
    {
      op: 'update',
      id: node.id,
      data: {
        ...linkPatch(node, link),
        ...(node.type === 'wall' ? { height: undefined } : {}),
      },
    },
  ]
  for (const level of targets) {
    const slice =
      node.type === 'wall'
        ? WallNode.parse({
            ...sharedWallShape(node),
            parentId: level.id,
            name: node.name,
            material: node.material,
            materialPreset: node.materialPreset,
            slots: node.slots,
            interiorMaterial: node.interiorMaterial,
            exteriorMaterial: node.exteriorMaterial,
            interiorMaterialPreset: node.interiorMaterialPreset,
            exteriorMaterialPreset: node.exteriorMaterialPreset,
            legacyFaceMaterials: node.legacyFaceMaterials,
          })
        : StructuralGridNode.parse({
            ...sharedAxisShape(node),
            parentId: level.id,
            name: node.name,
          })
    slice.metadata = linkPatch(slice, link).metadata
    changes.push({ op: 'create', node: slice })
  }
  return changes
}

function groupOf(node: Span) {
  const link = structureLink(node)
  return link && 'group' in link ? link.group : null
}

function peers(nodes: StructureNodes, node: Span) {
  const group = groupOf(node)
  const building = buildingOf(nodes, node)
  if (!group || !building) return []
  return Object.values(nodes).filter(
    (other): other is Span =>
      other.type === node.type && groupOf(other) === group && buildingOf(nodes, other) === building,
  )
}

export function unlinkStructure(nodes: StructureNodes, node: Member): NodeChange[] {
  if (!structureLink(node)) return []
  const members = node.type === 'column' ? [node] : peers(nodes, node)
  return members.map((member) => ({
    op: 'update',
    id: member.id,
    data: linkPatch(member),
  }))
}

function direction(axis: StructuralGridNode): Point {
  return [axis.end[0] - axis.start[0], axis.end[1] - axis.start[1]]
}

function axisPoint(axis: StructuralGridNode, t: number): Point {
  const [dx, dz] = direction(axis)
  return [axis.start[0] + dx * t, axis.start[1] + dz * t]
}

export function projectOnGridAxis(axis: StructuralGridNode, point: readonly [number, number]) {
  const [dx, dz] = direction(axis)
  const squared = dx * dx + dz * dz
  if (squared <= EPSILON) return null
  const fraction = Math.min(
    1,
    Math.max(0, ((point[0] - axis.start[0]) * dx + (point[1] - axis.start[1]) * dz) / squared),
  )
  return { fraction, point: axisPoint(axis, fraction) }
}

export function gridAxisIntersection(a: StructuralGridNode, b: StructuralGridNode): Point | null {
  const [ax, az] = direction(a)
  const [bx, bz] = direction(b)
  const det = ax * bz - az * bx
  if (Math.abs(det) <= EPSILON) return null
  const x = b.start[0] - a.start[0],
    z = b.start[1] - a.start[1]
  const t = (x * bz - z * bx) / det,
    u = (x * az - z * ax) / det
  return t >= -EPSILON && t <= 1 + EPSILON && u >= -EPSILON && u <= 1 + EPSILON
    ? axisPoint(a, t)
    : null
}

function columnPoint(
  nodes: StructureNodes,
  input: { column: ColumnNode; axes: string[]; fraction: number },
) {
  const { column, axes, fraction } = input
  const first = nodes[axes[0]!]
  if (
    !column.parentId ||
    first?.type !== 'structural-grid' ||
    first.parentId !== column.parentId ||
    !projectOnGridAxis(first, first.start)
  )
    return null
  if (axes.length === 1) return axisPoint(first, fraction)
  const second = nodes[axes[1]!]
  return second?.type === 'structural-grid' && second.parentId === column.parentId
    ? gridAxisIntersection(first, second)
    : null
}

export function planColumnBinding(
  nodes: StructureNodes,
  input: { id: string; axes: string[] },
): NodeChange[] {
  const column = nodes[input.id],
    first = nodes[input.axes[0]!]
  if (
    column?.type !== 'column' ||
    !canLinkStructure(column) ||
    first?.type !== 'structural-grid' ||
    input.axes.length > 2
  )
    return []
  const [x, y, z] = column.position
  const projection = projectOnGridAxis(first, [x, z])
  if (!projection) return []
  const link = { axes: input.axes, fraction: projection.fraction }
  const point = columnPoint(nodes, { column, ...link })
  return point
    ? [
        {
          op: 'update',
          id: column.id,
          data: { position: [point[0], y, point[1]], ...linkPatch(column, link) },
        },
      ]
    : []
}

export function resolveStructureEdits({
  before,
  next,
  changed,
  dirty,
}: {
  before: StructureNodes
  next: Record<string, AnyNode>
  changed: Iterable<AnyNodeId>
  dirty: Set<AnyNodeId>
}) {
  const axes = new Set<string>()
  const write = (node: Member) => {
    next[node.id] = node
    dirty.add(node.id)
    if (node.type === 'structural-grid') axes.add(node.id)
  }
  const detach = (node: Member) => write({ ...node, ...linkPatch(node) })
  for (const id of changed) {
    const old = before[id],
      current = next[id]
    if (!old || old === current) continue
    if (
      old.type === 'column' &&
      current?.type === 'column' &&
      structureLink(old) &&
      (old.parentId !== current.parentId ||
        old.position[0] !== current.position[0] ||
        old.position[2] !== current.position[2]) &&
      areSemanticValuesEqual(
        metadataRecord(old.metadata)[KEY],
        metadataRecord(current.metadata)[KEY],
      )
    )
      detach(current)
    if (old.type !== 'wall' && old.type !== 'structural-grid') continue
    if (old.type === 'structural-grid') axes.add(id)
    const group = groupOf(old)
    if (!group) continue
    const members = peers(before, old)
    const broken =
      !current ||
      current.type !== old.type ||
      current.parentId !== old.parentId ||
      groupOf(current) !== group ||
      (current.type === 'wall' &&
        (current.height != null ||
          current.topProfile ||
          current.endHeightOffset ||
          current.wallType === 'curtain'))
    for (const member of members) {
      const peer = next[member.id]
      if (peer?.type !== old.type) continue
      if (broken) {
        if (
          areSemanticValuesEqual(
            metadataRecord(member.metadata)[KEY],
            metadataRecord(peer.metadata)[KEY],
          )
        )
          detach(peer)
        continue
      }
      if (
        !current ||
        peer.id === id ||
        groupOf(peer) !== group ||
        buildingOf(next, peer) !== buildingOf(next, current)
      )
        continue
      if (
        current.type === 'wall' &&
        peer.type === 'wall' &&
        old.type === 'wall' &&
        !areSemanticValuesEqual(sharedWallShape(old), sharedWallShape(current))
      )
        write({ ...peer, ...sharedWallShape(current) })
      if (
        current.type === 'structural-grid' &&
        peer.type === 'structural-grid' &&
        old.type === 'structural-grid' &&
        !areSemanticValuesEqual(sharedAxisShape(old), sharedAxisShape(current))
      )
        write({ ...peer, ...sharedAxisShape(current) })
    }
  }
  if (!axes.size) return
  for (const column of Object.values(next)) {
    if (column.type !== 'column') continue
    const link = structureLink(column)
    if (!link || !('axes' in link) || !link.axes.some((id) => axes.has(id))) continue
    const point = columnPoint(next, { column, ...link })
    if (!point) detach(column)
    else if (point[0] !== column.position[0] || point[1] !== column.position[2])
      write({ ...column, position: [point[0], column.position[1], point[1]] })
  }
}
