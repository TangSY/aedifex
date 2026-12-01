import { expect, test } from 'bun:test'
import { captureRegistryVersions, effectIds, openDetachedScene } from '@aedifex/core/runtime'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { SceneBridge } from '../bridge/scene-bridge'
import { createAedifexMcpServer } from '../server'

test('landscape tools create namespaced site nodes and respect the project plugin setting', async () => {
  const scene = openDetachedScene(
    {
      nodes: {},
      rootNodeIds: [],
      collections: {},
      materials: {},
      installedPlugins: ['aedifex:trees'],
      hasExplicitPluginInstallState: true,
    },
    {
      base: { kind: 'authority', seq: 1 },
      context: {
        activeLevelId: null,
        selection: [],
        units: 'metric',
        catalogVersion: 'test',
        registryVersions: captureRegistryVersions(),
      },
      ids: effectIds('landscape_tool_test'),
    },
  )
  const bridge = new SceneBridge({ runtime: scene })
  bridge.loadDefault()
  const server = createAedifexMcpServer({ bridge })
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'nature-test', version: '0.0.0' })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

  try {
    const created = await client.callTool({
      name: 'add_lawn',
      arguments: {
        outline: [
          [0, 0],
          [4, 0],
          [4, 3],
          [0, 3],
        ],
        name: 'Front lawn',
      },
    })
    expect(created.isError, JSON.stringify(created.content)).toBeFalsy()
    const site = bridge.findNodes({ type: 'site' })[0]!
    expect(created.structuredContent).toMatchObject({ type: 'trees:lawn', parentId: site.id })
    expect(bridge.getChildren(site.id)).toContainEqual(
      expect.objectContaining({
        type: 'trees:lawn',
        name: 'Front lawn',
        height: 0.06,
      }),
    )

    const invalid = await client.callTool({
      name: 'add_lawn',
      arguments: {
        outline: [
          [0, 0],
          [4, 0],
          [0, 3],
          [4, 3],
        ],
      },
    })
    expect(invalid.isError).toBe(true)
    expect(
      bridge.getChildren(site.id).filter(({ type }) => String(type) === 'trees:lawn'),
    ).toHaveLength(1)

    bridge.loadJSON({ ...bridge.exportJSON(), installedPlugins: [] })
    const disabled = await client.callTool({
      name: 'add_hedge',
      arguments: {
        path: [
          [0, 0],
          [2, 0],
        ],
      },
    })
    expect(disabled.isError).toBe(true)
    expect(JSON.stringify(disabled)).toContain('plugin_disabled')
  } finally {
    await client.close()
    await server.close()
    scene.dispose()
  }
})
