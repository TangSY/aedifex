'use client'

import { type AnyNode, type AnyNodeId, useScene } from '@aedifex/core'
import { GardenNode } from '@aedifex/core/schema/nature'

export function editGardenParameters<N extends GardenNode>({
  node,
  patch,
}: {
  node: N
  patch: (current: N) => Partial<N>
}) {
  const scene = useScene.getState()
  const id = node.id as unknown as AnyNodeId
  const stored = GardenNode.safeParse(scene.nodes[id])
  if (!stored.success || stored.data.type !== node.type) return
  const update = patch(stored.data as N)
  if (GardenNode.safeParse({ ...stored.data, ...update }).success) {
    scene.updateNode(id, update as Partial<AnyNode>)
  }
}

export function ParameterNumber({
  label,
  min,
  max,
  step,
  value,
  commit,
}: {
  label: string
  min: number
  max: number
  step: number
  value: number
  commit: (value: number) => void
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs">
      {label}
      <input
        className="w-24 rounded border border-border bg-background px-2 py-1 text-right"
        key={value}
        defaultValue={value}
        min={min}
        max={max}
        step={step}
        type="number"
        onBlur={(event) => {
          const next = event.currentTarget.valueAsNumber
          if (Number.isFinite(next) && next >= min && next <= max) {
            if (next !== value) commit(next)
          } else {
            event.currentTarget.value = String(value)
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            event.currentTarget.value = String(value)
            event.currentTarget.blur()
          }
        }}
      />
    </label>
  )
}

export function ParameterColor({
  label,
  value,
  commit,
}: {
  label: string
  value: string
  commit: (value: string) => void
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs">
      {label}
      <input
        className="h-6 w-10 cursor-pointer rounded bg-background"
        key={value}
        defaultValue={value}
        onBlur={(event) => {
          if (event.currentTarget.value !== value) commit(event.currentTarget.value)
        }}
        type="color"
      />
    </label>
  )
}

export function ParameterRemove({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      className="self-end rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  )
}

export function ParameterAdd({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      className="rounded border border-border px-2 py-1.5 text-xs hover:bg-accent"
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  )
}
