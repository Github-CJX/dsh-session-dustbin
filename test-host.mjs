/**
 * Host-half tests for dsh-session-dustbin — run with `node test-host.mjs`.
 *
 * Everything happens in a fresh temp directory: no real DSH data is touched.
 * The suite covers the head-frame reader, the registry/file listing paths, the
 * delete recipe (archive → remove dir → remove head frame → prune markers) and
 * the loopback bridge guards.
 *
 * @module dsh-session-dustbin/test-host
 */

import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  deleteSession,
  listSessions,
  normalizeTitle,
  readHeadFrame,
  readWorkspaceState,
  sessionsRoot,
  workspaceStatePath,
} from './lib/sessions.js'
import { makeDustbinRoutes } from './lib/routes.js'
import { DUSTBIN_API } from './lib/protocol.js'

let passed = 0
let failed = 0

/** One assertion. */
function check(label, condition, detail) {
  if (condition) {
    passed += 1
    console.log(`  ok   ${label}`)
    return
  }
  failed += 1
  console.error(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

/** Deep-ish equality on JSON. */
function same(label, actual, expected) {
  check(label, JSON.stringify(actual) === JSON.stringify(expected), `got ${JSON.stringify(actual)}`)
}

const ID_A = 'session-aaaaaaaa-1111-4111-8111-111111111111'
const ID_B = 'session-bbbbbbbb-2222-4222-8222-222222222222'
const ID_GONE = 'session-cccccccc-3333-4333-8333-333333333333'
const ID_MARKER = 'session-dddddddd-4444-4444-8444-444444444444'

/** Build a temp DSH-shaped data directory. */
async function fixture() {
  const base = await mkdtemp(join(tmpdir(), 'dsh-dustbin-'))
  const root = join(base, 'sessions')
  const cache = join(base, 'storages', 'session_projcache', 'sessions')
  const workspace = join(base, 'storages', 'workspace.json')
  await mkdir(cache, { recursive: true })
  for (const [project, id] of [['proj-a', ID_A], ['proj-b', ID_B]]) {
    await mkdir(join(root, project, id), { recursive: true })
    await writeFile(join(root, project, id, 'session.jsonl.zstd'), 'not-a-real-log', 'utf8')
  }
  await writeFile(join(cache, `${ID_A}.json`), JSON.stringify({
    version: 4,
    record: {
      identity: { createdAt: 1000, cwd: 'D:\\proj-a' },
      rows: {
        title: { ver: 1, seq: 5, val: '标题 A' },
        sessionStats: { ver: 1, seq: 5, val: { turns: 3 } },
        sessionListMetadata: { ver: 1, seq: 5, val: { blank: false, lastPromptAt: 1500 } },
      },
    },
  }), 'utf8')
  await writeFile(join(cache, `${ID_B}.json`), JSON.stringify({
    version: 4,
    record: {
      identity: { createdAt: 2000, cwd: 'D:\\proj-b' },
      rows: {
        title: { ver: 1, seq: 9, val: '"标题 B"' },
        sessionStats: { ver: 1, seq: 9, val: { turns: 7 } },
      },
    },
  }), 'utf8')
  await writeFile(workspace, JSON.stringify({
    unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: ['w1'], archivedSessionIds: [ID_B, ID_MARKER] },
    tables: {
      workspaces: {
        w1: {
          path: 'D:\\proj-a',
          title: '工作区一',
          sessionIds: [ID_A, ID_B, ID_GONE],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      },
    },
  }), 'utf8')
  return { base, root, cache, workspace }
}

/** Fake registry with the surface the host half uses. */
function fakeRegistry(ids, archived, calls) {
  return {
    list: () => [{ id: 'w1', path: 'D:\\proj-a', title: '工作区一', sessionIds: ids }],
    archivedSessionIds: archived,
    archiveSession: async (id) => { calls.push(id) },
  }
}

/** Minimal IncomingMessage stand-in for the route handlers. */
function fakeRequest({ method = 'POST', body, remoteAddress = '127.0.0.1', headers = {} } = {}) {
  const payload = body === undefined ? [] : [Buffer.from(JSON.stringify(body), 'utf8')]
  return {
    method,
    headers: { host: '127.0.0.1:43120', ...headers },
    socket: { remoteAddress },
    async* [Symbol.asyncIterator]() {
      for (const chunk of payload) yield chunk
    },
  }
}

/** Minimal ServerResponse stand-in capturing status + JSON body. */
function fakeResponse() {
  const captured = { status: 0, body: undefined }
  return {
    captured,
    writeHead(status) { captured.status = status },
    end(text) {
      try {
        captured.body = JSON.parse(text)
      } catch {
        captured.body = text
      }
    },
  }
}

/** Find one route by path. */
function routeOf(routes, path) {
  return routes.find((route) => route.path === path)
}

console.log('normalizeTitle')
same('plain text is trimmed', normalizeTitle('  hello  '), 'hello')
same('wrapping double quotes are dropped', normalizeTitle('"quoted"'), 'quoted')
same('non-string resolves to empty', normalizeTitle(undefined), '')
same('inner quotes survive', normalizeTitle('"a"b"'), 'a"b')

console.log('readWorkspaceState')
{
  const state = await readWorkspaceState(join(tmpdir(), 'dsh-dustbin-missing', 'workspace.json'))
  same('missing file yields the empty shape', state, {
    global: { initialized: false, workspaceIds: [], archivedSessionIds: [] },
    tables: { workspaces: {} },
  })
}

console.log('readHeadFrame')
{
  const fixtureData = await fixture()
  const head = await readHeadFrame(ID_A, fixtureData.cache)
  same('title comes from the projection row', head.title, '标题 A')
  same('createdAt comes from identity', head.createdAt, 1000)
  same('turns come from sessionStats', head.turns, 3)
  same('lastPromptAt comes from sessionListMetadata', head.lastPromptAt, 1500)
  const missing = await readHeadFrame('session-nope', fixtureData.cache)
  check('unknown session yields undefined', missing === undefined)
  await rm(fixtureData.base, { recursive: true, force: true })
}

console.log('listSessions (file mode)')
{
  const data = await fixture()
  const listed = await listSessions({
    sessionsRoot: data.root,
    workspacePath: data.workspace,
    projectionCacheDir: data.cache,
  })
  same('only sessions with data are listed', listed.sessions.map((s) => s.id), [ID_B, ID_A])
  same('archived count reflects the archive set', listed.archived, 1)
  same('missing ids are reported as orphans', listed.orphans, [ID_GONE, ID_MARKER])
  const b = listed.sessions[0]
  same('quoted head-frame title is normalized', b.title, '标题 B')
  same('archived flag follows the archive set', b.archived, true)
  same('workspace title is attached', b.workspace, '工作区一')
  same('project directory is attached', b.project, 'proj-b')
  same('newest session sorts first', listed.sessions[0].createdAt > listed.sessions[1].createdAt, true)
  await rm(data.base, { recursive: true, force: true })
}

console.log('listSessions (live registry mode)')
{
  const data = await fixture()
  const calls = []
  const registry = fakeRegistry([ID_A], [ID_B], calls)
  const listed = await listSessions({
    sessionsRoot: data.root,
    workspacePath: data.workspace,
    projectionCacheDir: data.cache,
    workspaceRegistry: registry,
  })
  same('registry membership wins over the file', listed.sessions.map((s) => s.id), [ID_B, ID_A])
  same('registry archive set marks the row', listed.sessions[0].archived, true)
  same('file-only orphan is not listed in registry mode', listed.orphans, [])
  await rm(data.base, { recursive: true, force: true })
}

console.log('deleteSession (file mode)')
{
  const data = await fixture()
  const result = await deleteSession(ID_A, {
    sessionsRoot: data.root,
    workspacePath: data.workspace,
    projectionCacheDir: data.cache,
  })
  same('delete reports what it removed', {
    archived: result.archived,
    archivedNow: result.archivedNow,
    deletedDir: result.deletedDir,
    deletedHeadFrame: result.deletedHeadFrame,
    pruned: result.pruned,
  }, { archived: false, archivedNow: false, deletedDir: true, deletedHeadFrame: true, pruned: true })
  check('session directory is gone', await stat(join(data.root, 'proj-a', ID_A)).then(() => false, () => true))
  check('head frame is gone', await stat(join(data.cache, `${ID_A}.json`)).then(() => false, () => true))
  const state = JSON.parse(await readFile(data.workspace, 'utf8'))
  same('id is pruned from every workspace list', state.tables.workspaces.w1.sessionIds, [ID_B, ID_GONE])
  same('archive set keeps untouched ids', state.global.archivedSessionIds, [ID_B, ID_MARKER])
  const again = await deleteSession(ID_A, {
    sessionsRoot: data.root,
    workspacePath: data.workspace,
    projectionCacheDir: data.cache,
  })
  same('second delete is an idempotent no-op', {
    deletedDir: again.deletedDir,
    deletedHeadFrame: again.deletedHeadFrame,
    pruned: again.pruned,
  }, { deletedDir: false, deletedHeadFrame: false, pruned: false })
  await rm(data.base, { recursive: true, force: true })
}

console.log('deleteSession (live registry mode)')
{
  const data = await fixture()
  const calls = []
  const registry = fakeRegistry([ID_A, ID_B], [ID_B], calls)
  const result = await deleteSession(ID_A, {
    sessionsRoot: data.root,
    workspacePath: data.workspace,
    projectionCacheDir: data.cache,
    workspaceRegistry: registry,
  })
  same('active session is archived first', { archived: result.archived, archivedNow: result.archivedNow }, {
    archived: true,
    archivedNow: true,
  })
  same('archiveSession is called with the id', calls, [ID_A])
  const already = await deleteSession(ID_B, {
    sessionsRoot: data.root,
    workspacePath: data.workspace,
    projectionCacheDir: data.cache,
    workspaceRegistry: registry,
  })
  same('already archived session skips archiveSession', { archivedNow: already.archivedNow, calls }, {
    archivedNow: false,
    calls: [ID_A],
  })
  await rm(data.base, { recursive: true, force: true })
}

console.log('deleteSession guards')
{
  const data = await fixture()
  let threw = false
  try {
    await deleteSession('../evil', { sessionsRoot: data.root, workspacePath: data.workspace, projectionCacheDir: data.cache })
  } catch {
    threw = true
  }
  check('path-traversal id is rejected', threw)
  let threwAbsolute = false
  try {
    await deleteSession('C:\\Windows\\System32', { sessionsRoot: data.root, workspacePath: data.workspace, projectionCacheDir: data.cache })
  } catch {
    threwAbsolute = true
  }
  check('absolute-path id is rejected', threwAbsolute)
  await rm(data.base, { recursive: true, force: true })
}

console.log('bridge routes')
{
  const data = await fixture()
  const calls = []
  const routes = makeDustbinRoutes({
    pingPath: DUSTBIN_API.ping,
    listPath: DUSTBIN_API.list,
    deletePath: DUSTBIN_API.delete,
    sessionsRoot: data.root,
    workspacePath: data.workspace,
    projectionCacheDir: data.cache,
    workspaceRegistry: fakeRegistry([ID_A, ID_B], [ID_B], calls),
  })
  same('three routes are registered', routes.map((route) => route.path), [
    DUSTBIN_API.ping,
    DUSTBIN_API.list,
    DUSTBIN_API.delete,
  ])

  const ping = fakeResponse()
  await routeOf(routes, DUSTBIN_API.ping).handler(fakeRequest({ method: 'GET' }), ping)
  same('ping reports the live registry', { ok: ping.captured.body.ok, registry: ping.captured.body.registry }, {
    ok: true,
    registry: true,
  })

  const remote = fakeResponse()
  await routeOf(routes, DUSTBIN_API.list).handler(
    fakeRequest({ remoteAddress: '10.0.0.5', headers: { host: '10.0.0.5:43120' } }),
    remote,
  )
  same('non-loopback request is refused', { status: remote.captured.status, code: remote.captured.body.code }, {
    status: 403,
    code: 'forbidden',
  })

  const wrongMethod = fakeResponse()
  await routeOf(routes, DUSTBIN_API.list).handler(fakeRequest({ method: 'GET' }), wrongMethod)
  same('wrong method is refused', wrongMethod.captured.status, 405)

  const crossSite = fakeResponse()
  await routeOf(routes, DUSTBIN_API.list).handler(
    fakeRequest({ headers: { 'sec-fetch-site': 'cross-site' } }),
    crossSite,
  )
  same('cross-site fetch is refused', crossSite.captured.status, 403)

  const list = fakeResponse()
  await routeOf(routes, DUSTBIN_API.list).handler(fakeRequest({}), list)
  same('list route returns rows', {
    ok: list.captured.body.ok,
    ids: list.captured.body.sessions.map((session) => session.id),
  }, { ok: true, ids: [ID_B, ID_A] })

  const badId = fakeResponse()
  await routeOf(routes, DUSTBIN_API.delete).handler(fakeRequest({ body: { sessionId: '../../etc' } }), badId)
  same('delete route refuses a bad id', { ok: badId.captured.body.ok, code: badId.captured.body.code }, {
    ok: false,
    code: 'bad-session-id',
  })

  const goodId = fakeResponse()
  await routeOf(routes, DUSTBIN_API.delete).handler(fakeRequest({ body: { sessionId: ID_A } }), goodId)
  same('delete route deletes a valid id', { ok: goodId.captured.body.ok, deletedDir: goodId.captured.body.deletedDir }, {
    ok: true,
    deletedDir: true,
  })
  await rm(data.base, { recursive: true, force: true })
}

console.log('default path helpers')
{
  const home = process.env.DSH_HOME
  process.env.DSH_HOME = 'C:\\fake-dsh-home'
  same('sessionsRoot honors DSH_HOME', sessionsRoot(), 'C:\\fake-dsh-home\\sessions')
  same('workspaceStatePath honors DSH_HOME', workspaceStatePath(), 'C:\\fake-dsh-home\\storages\\workspace.json')
  if (home === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = home
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
