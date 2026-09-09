/**
 * Host-mount test — run with `node test-mount.mjs` (needs the package's own
 * dependencies installed: `pnpm install`).
 *
 * Boots the real lib/index.js against a stub cordis context and asserts the
 * plugin's two mounts:
 *   - `installSettingsSection` receives a branded namespace + an empty schema,
 *   - the loopback bridge registers exactly the three routes,
 *   - the registered handlers work against the live registry face.
 *
 * This is the closest thing to a DSH boot that runs without the app.
 *
 * @module dsh-session-dustbin/test-mount
 */

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, inject, name } from './lib/index.js'
import { DUSTBIN_API, DUSTBIN_NAMESPACE } from './lib/protocol.js'

let passed = 0
let failed = 0
function check(label, condition, detail) {
  if (condition) {
    passed += 1
    console.log(`  ok   ${label}`)
    return
  }
  failed += 1
  console.error(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

const ID = 'session-aaaaaaaa-1111-4111-8111-111111111111'
const base = await mkdtemp(join(tmpdir(), 'dsh-dustbin-mount-'))
// The plugin resolves every path from DSH_HOME, so pointing the stub host at a
// temp home keeps this test away from real session data.
process.env.DSH_HOME = base
const root = join(base, 'sessions')
const cache = join(base, 'storages', 'session_projcache', 'sessions')
await mkdir(join(root, 'proj-a', ID), { recursive: true })
await mkdir(cache, { recursive: true })
await writeFile(join(base, 'storages', 'workspace.json'), JSON.stringify({
  global: { initialized: true, workspaceIds: ['w1'], archivedSessionIds: [] },
  tables: { workspaces: { w1: { path: 'D:\\proj-a', title: '工作区一', sessionIds: [ID] } } },
}), 'utf8')
await writeFile(join(root, 'proj-a', ID, 'session.jsonl.zstd'), 'log', 'utf8')
await writeFile(join(cache, `${ID}.json`), JSON.stringify({
  record: {
    identity: { createdAt: 4242, cwd: 'D:\\proj-a' },
    rows: { title: { ver: 1, seq: 1, val: '挂载测试会话' } },
  },
}), 'utf8')

const archiveCalls = []
const registry = {
  list: () => [{ id: 'w1', path: 'D:\\proj-a', title: '工作区一', sessionIds: [ID] }],
  archivedSessionIds: [],
  archiveSession: async (id) => { archiveCalls.push(id) },
}

const routes = []
const settingsRegistrations = []
let effectLabels = []

/** Stub cordis context with the services the plugin injects. */
const ctx = {
  effect: (fn, label) => {
    effectLabels.push(label)
    const dispose = fn()
    return dispose
  },
  get: (service) => (service === 'workspaceRegistry' ? registry : undefined),
  inject: (deps, callback) => {
    // Both mounts depend on a service; hand back the same stub context.
    if (deps.includes('settings')) {
      const sctx = {
        effect: (fn) => fn(),
        settings: {
          register: (ns, schema, options) => {
            settingsRegistrations.push({ ns, schema, options })
            return { get: () => ({}), watch: () => () => {} }
          },
        },
      }
      return callback(sctx)
    }
    if (deps.includes('webServer')) {
      return callback({
        webServer: { register: (route) => { routes.push(route); return () => {} } },
      })
    }
    return callback(ctx)
  },
}

check('plugin exports its stable name', name === 'dsh-session-dustbin', name)
check('plugin declares its service requirements', inject.includes('webServer') && inject.includes('workspaceRegistry'),
  JSON.stringify(inject))

apply(ctx)

check('settings section is installed once', settingsRegistrations.length === 1, String(settingsRegistrations.length))
check('settings namespace is branded + owned by the plugin',
  String(settingsRegistrations[0]?.ns) === DUSTBIN_NAMESPACE, String(settingsRegistrations[0]?.ns))
check('settings schema is an empty object schema',
  settingsRegistrations[0]?.schema !== undefined && settingsRegistrations[0].schema !== null
  && (typeof settingsRegistrations[0].schema === 'object' || typeof settingsRegistrations[0].schema === 'function'),
  typeof settingsRegistrations[0]?.schema)

check('bridge registers ping + list + delete', routes.map((route) => route.path).join(',') === [
  DUSTBIN_API.ping,
  DUSTBIN_API.list,
  DUSTBIN_API.delete,
].join(','), routes.map((route) => route.path).join(','))

/** Minimal request/response doubles. */
const request = (method, body) => ({
  method,
  headers: { host: '127.0.0.1:43120' },
  socket: { remoteAddress: '127.0.0.1' },
  async* [Symbol.asyncIterator]() {
    if (body !== undefined) yield Buffer.from(JSON.stringify(body), 'utf8')
  },
})
const response = () => {
  const captured = { status: 0, body: undefined }
  return {
    captured,
    writeHead(status) { captured.status = status },
    end(text) { captured.body = JSON.parse(text) },
  }
}

const routeOf = (path) => routes.find((route) => route.path === path)

const ping = response()
await routeOf(DUSTBIN_API.ping).handler(request('GET'), ping)
check('ping handler answers ok with the live registry', ping.captured.body.ok === true
  && ping.captured.body.registry === true, JSON.stringify(ping.captured.body))

const list = response()
await routeOf(DUSTBIN_API.list).handler(request('POST', {}), list)
check('list handler reads the head frame through the mounted bridge',
  list.captured.body.ok === true
  && list.captured.body.sessions?.[0]?.id === ID
  && list.captured.body.sessions?.[0]?.title === '挂载测试会话',
  JSON.stringify(list.captured.body))

const del = response()
await routeOf(DUSTBIN_API.delete).handler(request('POST', { sessionId: ID }), del)
check('delete handler archives through the injected registry',
  del.captured.body.ok === true && archiveCalls.join(',') === ID, JSON.stringify(del.captured.body))

await rm(base, { recursive: true, force: true })

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
