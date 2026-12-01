import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { AnyNode, nodeKindOf } from '@aedifex/core/schema'

const root = resolve(import.meta.dir, '..')
const biome = join(root, 'node_modules/.bin/biome')
const biomeTestTimeout = 30_000
const cache = join(root, '.cache')
mkdirSync(cache, { recursive: true })
const scratch = mkdtempSync(join(cache, 'biome-architecture-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

type Diagnostic = {
  category: string
  severity: string
  message: string
  location: { path: string; start: { line: number } }
}

type Rule = {
  name: string
  decision: string
  sourceDirs: string[]
  rejected: string[]
  accepted: string[]
  legacy: Record<string, number>
}

const builtinKinds = AnyNode.options.map(nodeKindOf)

const rules: Rule[] = [
  {
    name: 'kind-switch',
    decision: 'E-002',
    sourceDirs: ['packages/viewer/src', 'packages/editor/src'],
    rejected: [
      `switch ((node?.type!) as NodeType) { case 'wall': renderWall(node); break }`,
      ...builtinKinds.map((kind) => `switch (nodeType) { case ${JSON.stringify(kind)}: break }`),
      `switch (nodeKind) { case 'trees:lawn': renderLawn(node); break }`,
    ],
    accepted: [
      `const renderer = nodeRegistry.get(node.type)?.renderer`,
      `switch (event.type) { case 'select': select(); break }`,
      `switch (node.type) { default: switch (mode) { case 'wall': break } }`,
    ],
    legacy: {
      'packages/editor/src/components/ai/ai-scene-serializer.ts': 8,
      'packages/editor/src/lib/geometry-script/author.ts': 3,
      'packages/editor/src/lib/point-ask/suggestions.ts': 12,
      'packages/editor/src/lib/print-feature-thickness.ts': 3,
    },
  },
  {
    name: 'move-handler-scene-write',
    decision: 'E-007',
    sourceDirs: ['packages/nodes/src', 'packages/editor/src', 'packages/plugin-trees/src'],
    rejected: [
      `emitter.on('grid:move', () => useScene.getState().updateNodes(patches))`,
      `const resize = useCallback(() => updateNode(id, patch), []); emitter.on('wall:move', resize)`,
      `function track() { useScene.setState({ nodes }); } emitter.on('roof:move', track)`,
      `emitter.on(\`\${kind}:move\` as never, () => useScene.getState().applyNodeChanges(changes))`,
    ],
    accepted: [
      `emitter.on('grid:move', () => useLiveNodeOverrides.getState().set(id, patch))`,
      `emitter.on('grid:move', () => useScene.getState().nodes[id])`,
      `emitter.on('grid:click', () => useScene.getState().updateNode(id, patch))`,
    ],
    legacy: { 'packages/nodes/src/door/tool.tsx': 1 },
  },
  {
    name: 'shift-snap-bypass',
    decision: 'E-004',
    sourceDirs: ['packages/nodes/src', 'packages/editor/src', 'packages/plugin-trees/src'],
    rejected: [
      `const target = event.shiftKey ? raw : Math.round(raw)`,
      `if (event.nativeEvent?.shiftKey) { target = raw } else { target = snapToGrid(raw) }`,
      `function position({ shiftKey }) { if (shiftKey) return raw; return snapToGrid(raw) }`,
      `const disableSnap = modifiers.shiftKey`,
      `const options = { bypassSnap: modifiers.shiftKey }`,
      `snapRelativeTarget(raw, event.nativeEvent?.shiftKey === true)`,
    ],
    accepted: [
      `const target = event.altKey ? raw : snapToGrid(raw)`,
      `const step = isGridSnapActive() ? gridSnapStep : 0`,
      `const selected = event.shiftKey ? appendSelection(id) : selectOnly(id)`,
      `const direction = event.shiftKey ? -1 : 1`,
      `if (!event.shiftKey) triggerSFX('sfx:grid-snap')`,
      `snapToGrid(resolveSelection(event.shiftKey))`,
    ],
    legacy: {
      'packages/editor/src/components/editor/floorplan-panel.tsx': 2,
      'packages/editor/src/components/tools/elevator/move-elevator-tool.tsx': 1,
      'packages/nodes/src/box-vent/move-tool.tsx': 2,
      'packages/nodes/src/building/move-tool.tsx': 1,
      'packages/nodes/src/chimney/move-tool.tsx': 2,
      'packages/nodes/src/cupola/move-tool.tsx': 2,
      'packages/nodes/src/eyebrow-vent/move-tool.tsx': 2,
      'packages/nodes/src/gutter/move-tool.tsx': 1,
      'packages/nodes/src/ridge-vent/move-tool.tsx': 1,
      'packages/nodes/src/shared/path-segment-affordance.ts': 1,
      'packages/nodes/src/shared/polygon-centroid-move.ts': 1,
      'packages/nodes/src/skylight/move-tool.tsx': 2,
      'packages/nodes/src/solar-panel/move-tool.tsx': 2,
      'packages/nodes/src/turbine-vent/move-tool.tsx': 2,
    },
  },
]

function lintWithPlugin(configPath: string, files: string[]): Diagnostic[] {
  const result = Bun.spawnSync(
    [
      biome,
      'lint',
      `--config-path=${configPath}`,
      '--reporter=json',
      '--max-diagnostics=none',
      ...files,
    ],
    { cwd: root },
  )
  const output = result.stdout.toString().trim()
  if (!output) throw new Error(`Biome exited ${result.exitCode}: ${result.stderr.toString()}`)
  const { diagnostics } = JSON.parse(output) as { diagnostics: Diagnostic[] }
  const otherErrors = diagnostics.filter(
    (diagnostic) => diagnostic.severity === 'error' && diagnostic.category !== 'plugin',
  )
  expect(otherErrors).toEqual([])
  return diagnostics.filter((diagnostic) => diagnostic.category === 'plugin')
}

const projectConfig = Bun.JSONC.parse(await Bun.file(join(root, 'biome.jsonc')).text()) as {
  overrides: { includes?: string[]; plugins?: string[] }[]
}

for (const { name, decision, sourceDirs, rejected, accepted, legacy } of rules) {
  describe(name, () => {
    const plugin = `./scripts/biome/${name}.grit`
    const config = join(scratch, `${name}.json`)
    const fixture = join(scratch, `${name}.ts`)
    writeFileSync(
      config,
      JSON.stringify({ linter: { rules: { preset: 'none' } }, plugins: [resolve(root, plugin)] }),
    )

    test(
      'rejects violations and permits ordinary code',
      () => {
        writeFileSync(fixture, [...rejected, ...accepted].join('\n'))
        const diagnostics = lintWithPlugin(config, [fixture])
        expect(
          diagnostics.every(
            ({ message, severity }) => message.includes(decision) && severity === 'error',
          ),
        ).toBe(true)
        expect(
          diagnostics.map(({ location }) => location.start.line).sort((a, b) => a - b),
        ).toEqual(rejected.map((_, index) => index + 1))
      },
      biomeTestTimeout,
    )

    test(
      'is enabled for the relevant project source',
      () => {
        for (const directory of sourceDirs) {
          const result = Bun.spawnSync(
            [
              biome,
              'lint',
              '--only=plugin',
              `--stdin-file-path=${directory}/architecture-rule-probe.ts`,
            ],
            { cwd: root, stdin: Buffer.from(rejected[0]!) },
          )
          expect(result.exitCode).toBe(1)
        }
      },
      biomeTestTimeout,
    )

    test(
      'legacy exceptions match only the current violations',
      () => {
        const exemptions = projectConfig.overrides
          .filter((override) => override.plugins?.includes(plugin))
          .flatMap((override) => override.includes ?? [])
          .filter((path) => path.startsWith('!') && !path.includes('*'))
          .map((path) => path.slice(1))
        expect(exemptions.sort()).toEqual(Object.keys(legacy).sort())

        if (exemptions.length === 0) return
        const counts: Record<string, number> = {}
        for (const { location } of lintWithPlugin(config, exemptions)) {
          const path = relative(root, resolve(root, location.path))
          counts[path] = (counts[path] ?? 0) + 1
        }
        expect(counts).toEqual(legacy)
      },
      biomeTestTimeout,
    )
  })
}
