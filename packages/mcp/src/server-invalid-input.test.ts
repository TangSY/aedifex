import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { z } from 'zod'
import { SceneBridge } from './bridge/scene-bridge'
import { createAedifexMcpServer } from './server'
import { SqliteSceneStore } from './storage/sqlite-scene-store'

// Arguments a schema rejects are refused with a code, as the chat refuses them (invalid_input):
// the SDK alone answers a bare "Input validation error" message. If an SDK upgrade moves its
// argument check, this fails rather than the code silently going missing.
describe('arguments a tool’s schema rejects', () => {
  async function connect() {
    const bridge = new SceneBridge()
    bridge.setScene({}, [])
    bridge.loadDefault()
    const store = new SqliteSceneStore({
      databasePath: join(mkdtempSync(join(tmpdir(), 'aedifex-mcp-invalid-')), 'pascal.db'),
    })
    const server = createAedifexMcpServer({ bridge, store })
    let calls = 0
    server.registerTool(
      'count_input',
      { inputSchema: z.object({ payload: z.unknown() }) },
      async () => {
        calls++
        return { content: [{ type: 'text', text: 'accepted' }] }
      },
    )
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'invalid-input-test', version: '0.0.0' })
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

    return {
      client,
      calls: () => calls,
      async close() {
        await client.close()
        await server.close()
        store.close()
      },
    }
  }

  test('come back as a tool error with the code invalid_input', async () => {
    const session = await connect()
    try {
      const result = await session.client.callTool({
        name: 'add_wall',
        arguments: { start: 'here', end: [1, 0] },
      })
      expect(result.isError).toBe(true)
      const answer = JSON.parse((result.content as Array<{ text: string }>)[0]!.text)
      expect(answer.code).toBe('invalid_input')
      expect(answer.error).toContain('Invalid arguments for tool add_wall')
      expect(answer.error).toContain('start')
    } finally {
      await session.close()
    }
  })

  test('accepts 350000 members and rejects the next member before invoking the tool', async () => {
    const session = await connect()
    const call = (items: number[]) =>
      session.client.callTool({
        name: 'count_input',
        arguments: { payload: { items } },
      })
    try {
      expect((await call([1])).content).toEqual([{ type: 'text', text: 'accepted' }])
      // The payload and items keys count alongside the array elements.
      const items = new Array<number>(349_998).fill(1)
      expect((await call(items)).isError).not.toBe(true)
      expect(session.calls()).toBe(2)
      items.push(1)
      const refused = await call(items)
      expect(refused.isError).toBe(true)
      const answer = JSON.parse((refused.content as Array<{ text: string }>)[0]!.text)
      expect(answer.code).toBe('invalid_input')
      expect(answer.error).toContain('maximum of 350000 elements')
      expect(session.calls()).toBe(2)
      expect((await call([])).isError).not.toBe(true)
      expect(session.calls()).toBe(3)
    } finally {
      await session.close()
    }
  })
})
