'use client'

import { PLANTING_LIMITS, type PlantingNode, PlantingSpecies } from '@aedifex/core/schema/nature'
import { PanelSection, SelectControl, ToggleControl } from '@aedifex/editor'
import {
  editGardenParameters,
  ParameterAdd,
  ParameterColor,
  ParameterNumber,
  ParameterRemove,
} from './parameter-controls'

const habits: { label: string; value: PlantingSpecies['habit'] }[] = [
  { value: 'mound', label: 'Mound' },
  { value: 'ball', label: 'Ball' },
  { value: 'spike', label: 'Spike' },
  { value: 'tuft', label: 'Tuft' },
  { value: 'carpet', label: 'Carpet' },
]

const layers: { label: string; value: PlantingSpecies['layer'] }[] = [
  { value: 'back', label: 'Back' },
  { value: 'mid', label: 'Middle' },
  { value: 'edge', label: 'Edge' },
]

const dimensions = [
  {
    key: 'height',
    label: 'Height (m)',
    min: PLANTING_LIMITS.minHeight,
    max: PLANTING_LIMITS.maxHeight,
  },
  {
    key: 'spread',
    label: 'Spread (m)',
    min: PLANTING_LIMITS.minSpread,
    max: PLANTING_LIMITS.maxSpread,
  },
  {
    key: 'spacing',
    label: 'Spacing (m)',
    min: PLANTING_LIMITS.minSpacing,
    max: PLANTING_LIMITS.maxSpacing,
  },
  { key: 'share', label: 'Relative share', min: 0.01, max: 100 },
] as const

export default function PlantingParameters({ node }: { node: PlantingNode }) {
  const update = (edit: (plants: PlantingSpecies[]) => PlantingSpecies[]) =>
    editGardenParameters({ node, patch: (live) => ({ plants: edit(live.plants) }) })
  const patchPlant = (index: number, patch: Partial<PlantingSpecies>) =>
    update((plants) => plants.map((plant, at) => (at === index ? { ...plant, ...patch } : plant)))

  return (
    <PanelSection title="Plants">
      {node.area !== undefined && (
        <ParameterNumber
          label="Area (m²)"
          min={PLANTING_LIMITS.minArea}
          max={PLANTING_LIMITS.maxArea}
          step={0.25}
          value={node.area}
          commit={(area) => editGardenParameters({ node, patch: () => ({ area }) })}
        />
      )}
      {node.plants.map((plant, index) => (
        <fieldset className="flex flex-col gap-2 rounded border border-border p-2" key={index}>
          <legend className="px-1 text-xs font-medium">Plant {index + 1}</legend>
          <SelectControl
            label="Habit"
            options={habits}
            value={plant.habit}
            onChange={(habit) => patchPlant(index, { habit })}
          />
          <SelectControl
            label="Layer"
            options={layers}
            value={plant.layer}
            onChange={(layer) => patchPlant(index, { layer })}
          />
          {dimensions.map(({ key, ...dimension }) => (
            <ParameterNumber
              {...dimension}
              key={key}
              step={0.01}
              value={plant[key]}
              commit={(value) => patchPlant(index, { [key]: value })}
            />
          ))}
          <ParameterColor
            label="Leaf color"
            value={plant.leafColor}
            commit={(leafColor) => patchPlant(index, { leafColor })}
          />
          <ToggleControl
            checked={Boolean(plant.flowerColor)}
            label="Flowers"
            onChange={(enabled) =>
              patchPlant(index, { flowerColor: enabled ? '#8062bf' : undefined })
            }
          />
          {plant.flowerColor && (
            <ParameterColor
              label="Flower color"
              value={plant.flowerColor}
              commit={(flowerColor) => patchPlant(index, { flowerColor })}
            />
          )}
          {node.plants.length > 1 && (
            <ParameterRemove
              label="Remove plant"
              onClick={() =>
                update((plants) =>
                  plants.length > 1 ? plants.filter((_, at) => at !== index) : plants,
                )
              }
            />
          )}
        </fieldset>
      ))}
      {node.plants.length < PLANTING_LIMITS.maxSpecies && (
        <ParameterAdd
          label="Add plant"
          onClick={() =>
            update((plants) =>
              plants.length < PLANTING_LIMITS.maxSpecies
                ? [...plants, PlantingSpecies.parse({})]
                : plants,
            )
          }
        />
      )}
    </PanelSection>
  )
}
