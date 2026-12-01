import { type AnyNodeDefinition, loadPlugin, nodeRegistry } from '@aedifex/core'
import { type AnyNode, type AnyNodeId, BaseNode } from '@aedifex/core/schema'
import { HedgeNode, LawnNode, PlantingNode, RockNode, TreeNode } from '@aedifex/core/schema/nature'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { SceneOperations } from '../operations'
import { ADDITIVE_TOOL_ANNOTATIONS } from './annotations'
import { toolError } from './errors'
import { persistencePayload, publishLiveSceneSnapshot } from './live-sync'

const NATURE_PLUGIN = 'aedifex:trees'
const treeCoordinate = z.number().finite().min(-100_000).max(100_000)

const landscapeTools = [
  { name: 'add_hedge', title: 'Add hedge', kind: 'trees:hedge', schema: HedgeNode },
  { name: 'add_lawn', title: 'Add lawn', kind: 'trees:lawn', schema: LawnNode },
  { name: 'add_planting', title: 'Add planting bed', kind: 'trees:planting', schema: PlantingNode },
  { name: 'add_rock', title: 'Add rock', kind: 'trees:rock', schema: RockNode },
  { name: 'add_tree', title: 'Plant tree', kind: 'trees:tree', schema: TreeNode },
] as const

export const LANDSCAPE_TOOL_NAMES = landscapeTools.map(({ name }) => name)

/** A detached host only needs these schemas. The editor loads full plugin definitions. */
export function registerLandscapeNodeSchemas(): Promise<void> {
  const nodes = landscapeTools.flatMap(({ kind, schema }) =>
    nodeRegistry.has(kind)
      ? []
      : [
          {
            kind,
            schema,
            schemaVersion: 1,
            category: 'site',
            defaults: () => ({}),
            capabilities: { deletable: true },
          } as unknown as AnyNodeDefinition,
        ],
  )
  return loadPlugin({ id: NATURE_PLUGIN, apiVersion: 2, nodes })
}

function resolveParent({
  nodes,
  type,
  requested,
}: {
  nodes: Record<AnyNodeId, AnyNode>
  type: 'site' | 'level'
  requested?: string
}) {
  if (requested) {
    const node = nodes[requested as AnyNodeId]
    return node?.type === type ? node : undefined
  }
  const candidates = Object.values(nodes).filter(
    (node) => node.type === type && (node.type !== 'level' || node.level === 0),
  )
  return candidates.length === 1 ? candidates[0] : undefined
}

export function registerLandscapeTools(server: McpServer, operations: SceneOperations): void {
  for (const { name, title, kind, schema } of landscapeTools) {
    const tree = kind === 'trees:tree'
    const fields = Object.fromEntries(
      Object.entries(schema.shape).filter(([key]) => !Object.hasOwn(BaseNode.shape, key)),
    )
    const inputSchema = z.strictObject({
      ...fields,
      name: z.string().trim().min(1).max(120).optional(),
      ...(tree
        ? {
            levelId: z.string().min(1).max(128).optional(),
            position: z.tuple([treeCoordinate, treeCoordinate]),
            height: z.number().positive().max(30).optional(),
            leafColor: z
              .string()
              .regex(/^#[0-9a-f]{6}$/i)
              .optional(),
            branchColor: z
              .string()
              .regex(/^#[0-9a-f]{6}$/i)
              .optional(),
          }
        : { siteId: z.string().min(1).max(128).optional() }),
    })
    server.registerTool(
      name,
      {
        title,
        description: `${tree ? 'Plant a Nature-plugin tree at [x, z] in the selected level’s metres.' : `Create an editable ${title.slice(4).toLowerCase()} in the selected Site’s XZ metres.`} Requires the Nature plugin. Select the parent explicitly when the scene has several candidates.`,
        annotations: ADDITIVE_TOOL_ANNOTATIONS,
        inputSchema,
      },
      async (input) => {
        const { nodes, installedPlugins } = operations.exportSceneGraph()
        if (installedPlugins && !installedPlugins.includes(NATURE_PLUGIN)) {
          return toolError('Install Nature in this project before adding landscape elements.', {
            code: 'plugin_disabled',
          })
        }
        const parentKey = tree ? 'levelId' : 'siteId'
        const requested: unknown = Reflect.get(input, parentKey)
        const parent = resolveParent({
          nodes,
          type: tree ? 'level' : 'site',
          requested: typeof requested === 'string' ? requested : undefined,
        })
        if (!parent) {
          return toolError(tree ? 'Select an existing ground level.' : 'Select an existing site.', {
            code: 'landscape_parent_required',
          })
        }
        const point = tree && 'position' in input ? input.position : undefined
        const parsed = schema.safeParse({
          ...input,
          parentId: parent.id,
          ...(point ? { position: [point[0], 0, point[1]] } : {}),
        })
        if (!parsed.success) {
          return toolError('The landscape parameters are invalid.', {
            code: 'invalid_input',
            issues: parsed.error.issues,
          })
        }
        const id = operations.createNode(parsed.data as unknown as AnyNode, parent.id)
        const persistence = await publishLiveSceneSnapshot(operations, name)
        const result = { id, type: kind, parentId: parent.id, ...persistencePayload(persistence) }
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          structuredContent: result,
        }
      },
    )
  }
}
