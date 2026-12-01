'use client'

import { HEDGE_LIMITS, type HedgeGap, type HedgeNode } from '@aedifex/core/schema/nature'
import { PanelSection } from '@aedifex/editor'
import {
  editGardenParameters,
  ParameterAdd,
  ParameterNumber,
  ParameterRemove,
} from './parameter-controls'

export default function HedgeParameters({ node }: { node: HedgeNode }) {
  const update = (edit: (gaps: HedgeGap[]) => HedgeGap[]) =>
    editGardenParameters({ node, patch: (live) => ({ gaps: edit(live.gaps) }) })
  const patchGap = (index: number, patch: Partial<HedgeGap>) =>
    update((gaps) => gaps.map((gap, at) => (at === index ? { ...gap, ...patch } : gap)))
  return (
    <PanelSection defaultExpanded={node.gaps.length > 0} title="Openings">
      {node.gaps.map((gap, index) => (
        <fieldset className="flex flex-col gap-2 rounded border border-border p-2" key={index}>
          <ParameterNumber
            label="Distance along hedge (m)"
            min={0}
            max={HEDGE_LIMITS.maxCoordinate * HEDGE_LIMITS.maxPoints}
            step={0.05}
            value={gap.at}
            commit={(at) => patchGap(index, { at })}
          />
          <ParameterNumber
            label="Opening width (m)"
            min={HEDGE_LIMITS.minGapWidth}
            max={HEDGE_LIMITS.maxGapWidth}
            step={0.05}
            value={gap.width}
            commit={(width) => patchGap(index, { width })}
          />
          <ParameterRemove
            label="Remove opening"
            onClick={() => update((current) => current.filter((_, at) => at !== index))}
          />
        </fieldset>
      ))}
      {node.gaps.length < HEDGE_LIMITS.maxGaps && (
        <ParameterAdd
          label="Add opening"
          onClick={() =>
            update((current) =>
              current.length < HEDGE_LIMITS.maxGaps ? [...current, { at: 1, width: 0.7 }] : current,
            )
          }
        />
      )}
    </PanelSection>
  )
}
