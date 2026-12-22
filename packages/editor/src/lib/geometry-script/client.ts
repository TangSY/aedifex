import type { GeometryScriptParamValue } from '@aedifex/core'
import type { GeometryScriptCompileOutput } from '@aedifex/geometry-script'
import type { GeometryScriptWorkerRequest, GeometryScriptWorkerResponse } from './protocol'

const COMPILE_TIMEOUT_MS = 20_000
const START_TIMEOUT_MS = 15_000

// Model-written code runs in a worker inside a sandboxed frame: an opaque
// origin (no cookies, storage or access to the editor) whose CSP allows only
// its own scripts and blob workers, so the code cannot reach the network,
// load fonts or images, or open frames. The worker inherits that policy.
const FRAME_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:"
const FRAME_HTML = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}"><script>
const outstanding = new Set()
const limit = 256 * 1024 * 1024
let worker
let ready = false

function shortError(value) {
  return typeof value === 'string' && value ? value.slice(0, 2000) : 'Geometry compilation failed'
}

// Only the GLB is binary. Bound the rest before cloning it into the editor.
function validBuild(output) {
  if (!output || Object.getPrototypeOf(output) !== Object.prototype) return false
  if (!(output.glb instanceof ArrayBuffer) || !output.glb.byteLength) return false
  let remaining = limit - output.glb.byteLength
  const seen = new Set()
  function fits(value, depth) {
    if (depth > 64 || remaining < 0) return false
    if (typeof value === 'string') remaining -= value.length * 2
    if (value == null || ['number', 'string', 'boolean'].includes(typeof value)) return remaining >= 0
    if (typeof value !== 'object') return false
    if (Array.isArray(value)) {
      if (value.length > remaining / 8) return false
      remaining -= value.length * 8
    } else if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
      return false
    }
    if (seen.has(value)) return false
    seen.add(value)
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue
      remaining -= 16 + key.length * 2
      if (!fits(value[key], depth + 1)) return false
    }
    seen.delete(value)
    return true
  }
  const { glb, ...metadata } = output
  return fits(metadata, 0)
}

function relay({ data }) {
  if (!worker || !data || typeof data !== 'object') return
  if (data.ready === true && !ready) {
    ready = true
    parent.postMessage({ ready: true }, '*')
    return
  }
  const { id, ok, output } = data
  if (!outstanding.delete(id)) return
  if (ok === true && validBuild(output)) {
    parent.postMessage({ id, ok: true, output }, '*', [output.glb])
  } else {
    const error = ok === true ? 'Invalid or oversized geometry result' : shortError(data.error)
    parent.postMessage({ id, ok: false, error }, '*')
  }
}

function crash(event) {
  if (!worker) return
  worker.terminate()
  worker = null
  outstanding.clear()
  parent.postMessage({ crashed: shortError(event.message) }, '*')
}

addEventListener('message', ({ source, data }) => {
  if (source !== parent || !data) return
  if (data.type === 'start') {
    if (worker || ready) return
    const url = URL.createObjectURL(new Blob([data.source], { type: 'text/javascript' }))
    worker = new Worker(url)
    URL.revokeObjectURL(url)
    worker.onmessage = relay
    worker.onmessageerror = crash
    worker.onerror = crash
    return
  }
  if (!worker || !ready || !Number.isSafeInteger(data.id) || outstanding.has(data.id)) return
  outstanding.add(data.id)
  worker.postMessage(data)
})
parent.postMessage({ frame: true }, '*')
</script>`

type Pending = {
  code: string
  resolve: (output: GeometryScriptCompileOutput) => void
  reject: (error: Error) => void
  timeout: ReturnType<typeof setTimeout>
}

type FrameMessage =
  | { frame: true }
  | { ready: true }
  | { crashed: string }
  | GeometryScriptWorkerResponse

let frame: HTMLIFrameElement | null = null
let started: Promise<Window> | null = null
let nextId = 1
const pending = new Map<number, Pending>()
let onFrameMessage: ((message: FrameMessage) => void) | null = null

function reset(error: Error) {
  frame?.remove()
  frame = null
  started = null
  for (const entry of pending.values()) {
    clearTimeout(entry.timeout)
    entry.reject(error)
  }
  pending.clear()
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent<FrameMessage>) => {
    if (!frame || event.source !== frame.contentWindow) return
    const message = event.data
    if (!message || typeof message !== 'object') return
    if ('crashed' in message) {
      if (onFrameMessage) onFrameMessage(message)
      else reset(new Error(message.crashed))
      return
    }
    if ('id' in message) {
      const entry = pending.get(message.id)
      if (!entry) return
      pending.delete(message.id)
      clearTimeout(entry.timeout)
      if (message.ok) withOwnHashes(message.output, entry.code).then(entry.resolve, entry.reject)
      else entry.reject(new Error(message.error))
      return
    }
    onFrameMessage?.(message)
  })
}

async function sha256(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The artifact and script hashes and the language, set here: nothing the sandboxed code reports about itself is trusted. */
async function withOwnHashes(
  output: GeometryScriptCompileOutput,
  code: string,
): Promise<GeometryScriptCompileOutput> {
  const [artifact, script] = await Promise.all([
    sha256(output.glb),
    sha256(new TextEncoder().encode(code)),
  ])
  return { ...output, sha256: artifact, script, language: 'three' }
}

/** Starts the sandbox frame and its compile worker once; a crash or timeout starts a fresh one. */
function startSandbox(): Promise<Window> {
  if (started) return started
  started = (async () => {
    if (typeof document === 'undefined') throw new Error('Geometry scripts compile in a browser')
    const { sandboxWorkerSource } = await import('@aedifex/geometry-script/sandbox')
    const iframe = document.createElement('iframe')
    iframe.sandbox.add('allow-scripts')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.style.display = 'none'
    iframe.srcdoc = FRAME_HTML
    frame = iframe
    const ready = new Promise<Window>((resolve, reject) => {
      const timer = setTimeout(() => {
        onFrameMessage = null
        reject(new Error('The script sandbox did not start'))
      }, START_TIMEOUT_MS)
      onFrameMessage = (message) => {
        if ('crashed' in message) {
          clearTimeout(timer)
          onFrameMessage = null
          reject(new Error(message.crashed))
          return
        }
        const target = iframe.contentWindow
        if (!target) return
        if ('frame' in message)
          target.postMessage({ type: 'start', source: sandboxWorkerSource }, '*')
        if ('ready' in message) {
          clearTimeout(timer)
          onFrameMessage = null
          resolve(target)
        }
      }
    })
    document.body.appendChild(iframe)
    return ready
  })()
  started.catch((error: unknown) =>
    reset(error instanceof Error ? error : new Error(String(error))),
  )
  return started
}

/**
 * Runs a geometry script in the sandbox and returns its GLB + manifest. A
 * script that hangs is stopped with its sandbox; the next compile starts fresh.
 */
export async function compileGeometryScriptInWorker(input: {
  code: string
  params?: Record<string, GeometryScriptParamValue>
  /** What the host builds it for (a room's floor), in the host's frame. */
  inputs?: Record<string, unknown>
}): Promise<GeometryScriptCompileOutput> {
  const target = await startSandbox()
  const id = nextId++
  const request: GeometryScriptWorkerRequest = {
    id,
    code: input.code,
    params: input.params,
    inputs: input.inputs,
  }
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reset(new Error(`The script ran longer than ${COMPILE_TIMEOUT_MS / 1000} s and was stopped`))
    }, COMPILE_TIMEOUT_MS)
    pending.set(id, { code: input.code, resolve, reject, timeout })
    target.postMessage(request, '*')
  })
}
