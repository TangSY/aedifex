import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { compileGeometryScript } from '@aedifex/geometry-script'

function sandbox() {
  const source = readFileSync(new URL('./client.ts', import.meta.url), 'utf8')
  const script = source.split('<script>')[1]!.split('</script>')[0]!
  const sent: unknown[] = []
  const replies: { message: unknown; transfer?: ArrayBuffer[] }[] = []
  const host = {
    postMessage(message: unknown, _origin: string, transfer?: ArrayBuffer[]) {
      replies.push({ message, transfer })
    },
  }
  let receive: (event: { source: object; data: unknown }) => void
  let worker!: FrameWorker
  class FrameWorker {
    constructor() {
      worker = this
    }
    onmessage!: (event: { data: unknown }) => void
    onerror!: (event: { message: string }) => void
    postMessage(data: unknown) {
      sent.push(data)
    }
    terminate() {}
  }
  const listen = (_name: string, handler: typeof receive) => {
    receive = handler
  }
  const run = new Function('parent', 'Worker', 'addEventListener', script)
  run(host, FrameWorker, listen)
  const send = (data: unknown, origin = host) => receive({ source: origin, data })
  const reply = (data: unknown) => worker.onmessage({ data })
  send({ type: 'start', source: '' })
  reply({ ready: true })
  return { send, reply, sent, replies, worker }
}

test('only requested builds cross the frame once, with the compiled GLB transferred', async () => {
  const output = await compileGeometryScript({
    code: 'export default function build({ THREE }) { return new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()) }',
  })
  const { send, reply, sent, replies } = sandbox()
  const success = { id: 2, ok: true, output }
  reply({ ready: true })
  reply(success)
  send({ id: 2 }, { postMessage() {} })
  expect(sent).toHaveLength(0)
  send({ id: 1 })
  send({ id: 2 })
  send({ id: 2 })
  expect(sent).toHaveLength(2)
  reply({ ...success, extra: 'discard' })
  reply(success)
  reply({ id: 1, ok: false, error: 'a'.repeat(3000) })
  expect(replies.map((r) => r.message)).toEqual([
    { frame: true },
    { ready: true },
    success,
    { id: 1, ok: false, error: 'a'.repeat(2000) },
  ])
  expect(replies[2]?.transfer?.[0]).toBe(output.glb)
})

test('malformed results consume only their own request and a crash closes the relay', () => {
  const { send, reply, replies, worker } = sandbox()
  const cyclic: Record<string, unknown> = {}
  cyclic.self = cyclic
  let id = 0
  for (const manifest of [cyclic, new Map(), new Uint8Array(2), 1n, new Array(40_000_000)]) {
    send({ id: ++id })
    reply({ id, ok: true, output: { glb: new ArrayBuffer(1), manifest } })
    expect(replies.at(-1)?.message).toMatchObject({ id, ok: false })
  }
  send({ id: ++id })
  worker.onerror({ message: 'stopped' })
  reply({ id, ok: false, error: 'late' })
  expect(replies.at(-1)?.message).toEqual({ crashed: 'stopped' })
})
