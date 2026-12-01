# @aedifex/plugin-trees

The Aedifex Nature plugin adds procedural plants and Site landscaping to the editor. The original tree, flower and grass nodes retain their saved data format.

| Kind             | Editing                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| `trees:tree`     | Place an oak, pine, aspen, ash, bush or trellis. Edit its size, height, foliage, trunk, seed and tint.          |
| `trees:flower`   | Place daisy, tulip or lavender clusters with a height and petal color.                                          |
| `trees:grass`    | Place meadow, fescue or reed tufts with a height and blade color.                                               |
| `trees:lawn`     | Draw a terrain-following area. Brush grass coverage, height or flowers. Edit the mix, season, density and wind. |
| `trees:hedge`    | Draw an open run or a closed hedge. Edit curvature, width, height, shearing and gaps.                           |
| `trees:planting` | Draw a bed of seeded plants. Edit species, planting patterns, soil or mulch and edging.                         |
| `trees:rock`     | Place a seeded rock with a reshapable footprint. Edit its type, height, shape and weathering.                   |

Find the last four tools in **Nature → Landscape**. Click to add points and press Enter or double-click to finish. Click near the first point to close the outline or hedge. The garden tools use the same Site coordinates in 2D and 3D, including when a building is rotated. The lawn brush records one undoable stroke per drag. Select a lawn or rock to reshape the boundary with its handles.

Each garden node stores its parameters and a seed. Meshes are generated from that data in the viewport and when exporting the model. The lawn is clipped to the property and around ground-storey buildings, paving and planting beds.

## Host registration

The core manifest, the editor panel and the site-plan contributor each use their public registration entry.

```ts
import { extendPluginDiscovery } from '@aedifex/core'
import { registerEditorHostPanel, registerSitePlanContributor } from '@aedifex/editor'
import { treesHostPanel, treesPlugin, treesSitePlanContributor } from '@aedifex/plugin-trees'

extendPluginDiscovery(async () => [treesPlugin])
registerEditorHostPanel(treesHostPanel)
registerSitePlanContributor(treesPlugin.id, treesSitePlanContributor)
```

The shared entry `@aedifex/core/schema/nature` validates stored Nature nodes in MCP and editor hosts. The plugin owns the registration, tools, and renderers.

Trees use [ez-tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck. See [LICENSE](LICENSE) for source and geometry attribution.
