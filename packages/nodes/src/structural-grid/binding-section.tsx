'use client'

import {
  type ColumnNode,
  canLinkStructure,
  getLevelDisplayName,
  type NodeChange,
  planColumnBinding,
  planStructureSpan,
  type StructuralGridNode,
  structureChangeBatch,
  structureLevels,
  structureLink,
  unlinkStructure,
  useAedifexI18n,
  useScene,
  type WallNode,
} from '@aedifex/core'
import { useState } from 'react'
import { collectStructuralGridAxes, resolveStructuralGridSnap } from './coordination'

const control =
  'w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground'
const button = `${control} hover:bg-accent disabled:opacity-50`

function AxisFields({ axis }: { axis: StructuralGridNode }) {
  const i18n = useAedifexI18n()
  const update = useScene((state) => state.updateNode)
  const start = i18n._({ id: 'node.structural-grid.start', message: 'Start' })
  const end = i18n._({ id: 'node.structural-grid.end', message: 'End' })
  const [invalid, setInvalid] = useState(false)
  return (
    <form
      className="grid grid-cols-2 gap-2 text-xs"
      key={JSON.stringify([axis.id, axis.label, axis.start, axis.end])}
      onSubmit={(event) => {
        event.preventDefault()
        const form = event.currentTarget
        const label = (form.elements.namedItem('label') as HTMLInputElement).value.trim()
        const point = (key: string): [number, number] => [
          (form.elements.namedItem(`${key}0`) as HTMLInputElement).valueAsNumber,
          (form.elements.namedItem(`${key}1`) as HTMLInputElement).valueAsNumber,
        ]
        const a = point('start'),
          b = point('end')
        if (
          !label ||
          ![...a, ...b].every(Number.isFinite) ||
          Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001
        ) {
          setInvalid(true)
          return
        }
        setInvalid(false)
        update(axis.id, { label, start: a, end: b })
      }}
    >
      <label className="col-span-2">
        {i18n._({ id: 'node.structural-grid.label', message: 'Axis label' })}
        <input className={control} defaultValue={axis.label} maxLength={12} name="label" required />
      </label>
      {(['start', 'end'] as const).flatMap((key) =>
        ([0, 1] as const).map((index) => (
          <label key={key + index}>
            {key === 'start' ? start : end} {index === 0 ? 'X' : 'Z'} (m)
            <input
              type="number"
              step="any"
              className={control}
              defaultValue={axis[key][index]}
              name={key + index}
              required
            />
          </label>
        )),
      )}
      {invalid && (
        <span className="col-span-2" role="alert">
          {i18n._({
            id: 'node.structural-grid.conflict',
            message: 'Check for overlapping geometry or invalid axes.',
          })}
        </span>
      )}
      <button type="submit" className={`${button} col-span-2`}>
        {i18n._({ id: 'node.structural-grid.apply', message: 'Apply axis changes' })}
      </button>
    </form>
  )
}

export default function BindingSection({
  node,
}: {
  node: WallNode | ColumnNode | StructuralGridNode
}) {
  const i18n = useAedifexI18n()
  const nodes = useScene((state) => state.nodes)
  const [failed, setFailed] = useState<string | null>(null)
  const link = structureLink(node)
  const commit = (changes: NodeChange[]) => {
    setFailed(changes.length ? null : node.id)
    if (changes.length) useScene.getState().applyNodeChanges(structureChangeBatch(changes))
  }
  const levels = node.type === 'column' ? [] : structureLevels(nodes, node)
  const targets = levels.slice(levels.findIndex((level) => level.id === node.parentId) + 1)
  const snap =
    node.type === 'column'
      ? resolveStructuralGridSnap(
          [node.position[0], node.position[2]],
          collectStructuralGridAxes(nodes, node.parentId),
        )
      : null
  const boundAxes =
    link && 'axes' in link
      ? link.axes
          .map((id) => nodes[id as StructuralGridNode['id']])
          .map((axis) => (axis?.type === 'structural-grid' ? axis.label : '?'))
          .join(' · ')
      : null
  const extend = i18n._({ id: 'node.wall.span', message: 'Extend wall through level' })
  const canBind = canLinkStructure(node)
  if (
    !link &&
    node.type !== 'structural-grid' &&
    (!canBind || (node.type === 'column' ? !snap : !targets.length))
  )
    return null
  return (
    <div className="flex flex-col gap-2 text-xs">
      {node.type === 'structural-grid' && <AxisFields axis={node} />}
      {link ? (
        <>
          <span>
            {boundAxes ??
              i18n._({ id: 'node.structural-grid.linked', message: 'Linked across levels' })}
          </span>
          <button
            type="button"
            className={button}
            onClick={() => commit(unlinkStructure(nodes, node))}
          >
            {i18n._({ id: 'node.structural-grid.unlink', message: 'Unlink and keep geometry' })}
          </button>
        </>
      ) : (
        canBind && (
          <>
            {node.type === 'wall' && (
              <select
                aria-label={extend}
                className={control}
                value=""
                onChange={(event) =>
                  commit(
                    planStructureSpan(nodes, { id: node.id, topId: event.currentTarget.value }),
                  )
                }
              >
                <option disabled value="">
                  {extend}
                </option>
                {targets.map((level) => (
                  <option key={level.id} value={level.id}>
                    {getLevelDisplayName(level)}
                  </option>
                ))}
              </select>
            )}
            {node.type === 'structural-grid' && levels.length > 1 && (
              <button
                type="button"
                className={button}
                onClick={() => commit(planStructureSpan(nodes, { id: node.id }))}
              >
                {i18n._({ id: 'node.structural-grid.share', message: 'Share axis on all levels' })}
              </button>
            )}
            {node.type === 'column' && snap && (
              <button
                type="button"
                className={button}
                onClick={() =>
                  commit(
                    planColumnBinding(nodes, {
                      id: node.id,
                      axes: snap.axes.map((axis) => axis.id),
                    }),
                  )
                }
              >
                {i18n._({ id: 'node.column.bind', message: 'Bind to grid' })} · {snap.reference}
              </button>
            )}
          </>
        )
      )}
      {failed === node.id && (
        <p role="alert">
          {i18n._({
            id: 'node.structural-grid.conflict',
            message: 'Check for overlapping geometry or invalid axes.',
          })}
        </p>
      )}
    </div>
  )
}
