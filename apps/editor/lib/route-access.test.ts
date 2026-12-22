import { afterEach, beforeEach, expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import * as artifacts from '../app/api/artifacts/[sha256]/route'
import * as events from '../app/api/scenes/[id]/events/route'
import * as published from '../app/api/scenes/[id]/public/route'
import * as scene from '../app/api/scenes/[id]/route'
import * as share from '../app/api/scenes/[id]/share/route'
import * as thumbnail from '../app/api/scenes/[id]/thumbnail/route'
import * as scenes from '../app/api/scenes/route'
import { gateRequest } from '../proxy'
import { __resetSceneStoreForTests } from './scene-store-server'
import { issueSession, SESSION_COOKIE } from './self-host-auth'

const saved = new Map<string, string | undefined>()
beforeEach(() => {
  for (const key of [
    'NODE_ENV',
    'AEDIFEX_AUTH',
    'AEDIFEX_ADMIN_PASSWORD',
    'AEDIFEX_SCENE_API_TOKEN',
    'AEDIFEX_SCENE_API_ALLOW_LOOPBACK_WITHOUT_TOKEN',
    'AEDIFEX_DB_PATH',
    'AEDIFEX_SCENE_API_RATE_LIMIT',
  ]) {
    saved.set(key, process.env[key])
    delete process.env[key]
  }
  process.env.NODE_ENV = 'production'
  process.env.AEDIFEX_SCENE_API_RATE_LIMIT = '0'
  // Public and artifact reads check share markers even without a session.
  process.env.AEDIFEX_DB_PATH = join(process.cwd(), randomUUID(), 'test.db')
  __resetSceneStoreForTests()
})

afterEach(() => {
  __resetSceneStoreForTests()
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  saved.clear()
})

const id = 'private-scene'
const sha256 = 'a'.repeat(64)
const path = `/api/scenes/${id}`
const artifactPath = `/api/artifacts/${sha256}`
const context = { params: Promise.resolve({ id, sha256 }) }
const routes = [
  ['GET', '/api/scenes', scenes.GET],
  ['POST', '/api/scenes', scenes.POST],
  ['GET', path, scene.GET],
  ['PUT', path, scene.PUT],
  ['PATCH', path, scene.PATCH],
  ['DELETE', path, scene.DELETE],
  ['GET', `${path}/events`, events.GET],
  ['GET', `${path}/share`, share.GET],
  ['POST', `${path}/share`, share.POST],
  ['GET', `${path}/thumbnail`, thumbnail.GET],
  ['POST', `${path}/thumbnail`, thumbnail.POST],
  ['GET', artifactPath, artifacts.GET],
  ['PUT', artifactPath, artifacts.PUT],
] as const

for (const [label, url, host, optIn] of [
  ['local names without opt-in', 'http://localhost', 'localhost', false],
  ['external URL with local Host', 'https://editor.example', 'localhost', true],
  ['local URL with external Host', 'http://localhost', 'editor.example', true],
] as const)
  for (const password of [false, true])
    test(`production access: ${label}, ${password ? 'signed out' : 'unconfigured'}`, async () => {
      if (optIn) process.env.AEDIFEX_SCENE_API_ALLOW_LOOPBACK_WITHOUT_TOKEN = '1'
      if (password) process.env.AEDIFEX_ADMIN_PASSWORD = randomUUID()
      const request = (pathname: string, method = 'GET') =>
        new NextRequest(url + pathname, {
          method,
          headers: {
            host,
            'x-forwarded-host': 'localhost',
            'x-forwarded-for': '127.0.0.1',
            'x-real-ip': '127.0.0.1',
          },
        })

      const page = gateRequest(request('/settings'))
      expect(page?.status).toBe(307)
      expect(new URL(page!.headers.get('location')!).pathname).toBe(password ? '/login' : '/setup')
      const status = password ? 401 : 503
      expect(gateRequest(request('/api/plugins/mint/session'))?.status).toBe(status)
      for (const [method, pathname, handle] of routes) {
        const req = request(pathname, method)
        expect(gateRequest(req)).toBeNull()
        const response = await handle(req, context)
        expect([method, pathname, response.status, await response.json()]).toEqual([
          method,
          pathname,
          status,
          { error: password ? 'unauthorized' : 'scene_api_token_required' },
        ])
      }
      const hidden = await published.GET(request(`${path}/public`), context)
      expect(hidden.status).toBe(404)
      expect(await hidden.json()).toEqual({ error: 'not_found' })

      if (password) {
        const signedIn = request('/api/scenes?limit=0')
        signedIn.headers.set('cookie', `${SESSION_COOKIE}=${issueSession()}`)
        // Successful auth reaches query validation before any database access.
        expect((await scenes.GET(signedIn)).status).toBe(400)
      }
    })
