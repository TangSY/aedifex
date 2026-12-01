'use client'

import { LAWN_LIMITS, type LawnFlower, type LawnNode } from '@aedifex/core/schema/nature'
import { PanelSection, SelectControl, ToggleControl } from '@aedifex/editor'
import {
  editGardenParameters,
  ParameterAdd,
  ParameterColor,
  ParameterNumber,
  ParameterRemove,
} from './parameter-controls'

const flowers: { label: string; value: LawnFlower['species'] }[] = [
  { label: 'Daisy', value: 'daisy' },
  { label: 'Clover', value: 'clover' },
  { label: 'Yarrow', value: 'yarrow' },
]

export default function LawnParameters({ node }: { node: LawnNode }) {
  const update = (edit: (flowers: LawnFlower[]) => LawnFlower[]) =>
    editGardenParameters({ node, patch: (live) => ({ flowers: edit(live.flowers) }) })
  const patchFlower = (index: number, patch: Partial<LawnFlower>) =>
    update((current) => current.map((entry, at) => (index === at ? { ...entry, ...patch } : entry)))
  return (
    <>
      <PanelSection title="Flower species">
        {node.flowers.map((flower, index) => (
          <fieldset className="flex flex-col gap-2 rounded border border-border p-2" key={index}>
            <SelectControl
              label="Species"
              options={flowers}
              value={flower.species}
              onChange={(species) => patchFlower(index, { species })}
            />
            <ParameterNumber
              label="Relative share"
              min={0.01}
              max={100}
              step={0.01}
              value={flower.share}
              commit={(share) => patchFlower(index, { share })}
            />
            <ToggleControl
              checked={Boolean(flower.color)}
              label="Custom color"
              onChange={(value) => patchFlower(index, { color: value ? '#fff4dd' : undefined })}
            />
            {flower.color && (
              <ParameterColor
                label="Flower color"
                value={flower.color}
                commit={(color) => patchFlower(index, { color })}
              />
            )}
            <ParameterRemove
              label="Remove flower"
              onClick={() => update((current) => current.filter((_, at) => at !== index))}
            />
          </fieldset>
        ))}
        {node.flowers.length < LAWN_LIMITS.maxSpecies && (
          <ParameterAdd
            label="Add flower"
            onClick={() =>
              update((current) => {
                if (current.length >= LAWN_LIMITS.maxSpecies) return current
                const species =
                  flowers.find(({ value }) => !current.some((flower) => flower.species === value))
                    ?.value ?? 'daisy'
                return [...current, { species, share: 1 }]
              })
            }
          />
        )}
      </PanelSection>
      {node.strokes.length > 0 && (
        <PanelSection title={`Brush strokes (${node.strokes.length})`}>
          <ParameterRemove
            label="Remove last stroke"
            onClick={() =>
              editGardenParameters({
                node,
                patch: (live) => ({ strokes: live.strokes.slice(0, -1) }),
              })
            }
          />
        </PanelSection>
      )}
    </>
  )
}
