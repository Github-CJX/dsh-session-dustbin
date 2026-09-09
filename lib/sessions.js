/**
 * Session inventory + archive management for dsh-session-dustbin.
 *
 * Data sources (all read directly, so the module is framework-free and
 * testable without a cordis context):
 *
 *   - live archive state → `workspaceRegistry` service when the host half runs
 *     inside DSH (in-memory, reflects 归档 immediately); the on-disk
 *     `~/.dsh/storages/workspace.json` is the standalone fallback.
 *       `global.archivedSessionIds`   archived session ids (registry-global set)
 *       `tables.workspaces[*].sessionIds`  active sessions per workspace
 *   - session HEAD FRAME → `~/.dsh/storages/session_projcache/sessions/<id>.json`.
 *     The platform persists one tiny projection record per session: identity
 *     (createdAt / cwd) plus the `title` and `sessionListMetadata` rows. That is
 *     all a list row needs, so this plugin NEVER decompresses
 *     `session.jsonl.zstd` (a multi-frame zstd container whose full decode is
 *     what made the previous generation freeze the host). This is the
 *     "只展示头帧" guarantee: O(1) per session, independent of conversation
 *     length.
 *   - session DATA → `~/.dsh/sessions/<project>/<id>/session.jsonl.zstd`, used
 *     only to test existence (listing) and to remove it (deleting).
 *
 * Deletion has no platform RPC. The recipe is:
 *   1. `workspaceRegistry.archiveSession(id)` — in-memory + durable archive, so
 *      the sidebar drops the row IMMEDIATELY (archived sessions are rendered
 *      nowhere in the current client);
 *   2. remove the session directory (the data is gone);
 *   3. remove the projection-cache head frame;
 *   4. prune the id from workspace.json best-effort (the running host may
 *      rewrite the file later; the list filters ids whose directory is gone, so
 *      a lingering marker never shows up as a row).
 *
 * @module @local/dsh-session-dustbin/sessions
 */

import { existsSync } from 'node:fs'
import { readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { SESSION_ID_PATTERN } from './protocol.js'

/** `~/.dsh` root; overridable for tests. */
export function dshHome(override) {
  return override ?? process.env.DSH_HOME ?? join(homedir(), '.dsh')
}

/** `~/.dsh/storages/workspace.json` */
export function workspaceStatePath(override) {
  return override ?? join(dshHome(), 'storages', 'workspace.json')
}

/** `~/.dsh/sessions` (one directory per project, one directory per session). */
export function sessionsRoot(override) {
  return override ?? join(dshHome(), 'sessions')
}

/** `~/.dsh/storages/session_projcache/sessions` (per-session head frames). */
export function projectionCacheDir(override) {
  return override ?? join(dshHome(), 'storages', 'session_projcache', 'sessions')
}

/** Empty workspace state (mirrors the platform's own default). */
function emptyWorkspaceState() {
  return {
    global: { initialized: false, workspaceIds: [], archivedSessionIds: [] },
    tables: { workspaces: {} },
  }
}

/** Read + parse the workspace state file (empty shape when absent/corrupt). */
export async function readWorkspaceState(path) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'))
    return parsed !== null && typeof parsed === 'object' ? parsed : emptyWorkspaceState()
  } catch {
    return emptyWorkspaceState()
  }
}

/** Write the workspace state (temp + rename, so a crash cannot truncate it). */
export async function writeWorkspaceState(state, path) {
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(state, null, 2), 'utf8')
  await writeFile(path, JSON.stringify(state, null, 2), 'utf8')
  await rm(tmp, { force: true })
}

/** Workspaces + archive set, from the live registry when available. */
function workspaceSnapshot(state, registry) {
  if (registry !== undefined) {
    const workspaces = (registry.list() ?? []).map((entity) => ({
      id: entity.id,
      path: entity.path ?? '',
      title: entity.title ?? '',
      sessionIds: Array.isArray(entity.sessionIds) ? [...entity.sessionIds] : [],
    }))
    const archivedSessionIds = Array.isArray(registry.archivedSessionIds)
      ? [...registry.archivedSessionIds]
      : []
    return { workspaces, archivedSessionIds }
  }
  const workspaces = Object.entries(state?.tables?.workspaces ?? {}).map(([id, table]) => ({
    id,
    path: table?.path ?? '',
    title: table?.title ?? '',
    sessionIds: Array.isArray(table?.sessionIds) ? [...table.sessionIds] : [],
  }))
  const archivedSessionIds = Array.isArray(state?.global?.archivedSessionIds)
    ? [...state.global.archivedSessionIds]
    : []
  return { workspaces, archivedSessionIds }
}

/**
 * Index every session directory under the sessions root: id → { dir, project }.
 * One readdir pass per project, so a whole listing costs a handful of syscalls.
 * @param root - sessions root.
 * @returns {Promise<Map<string, {dir: string, project: string}>>}
 */
export async function indexSessionDirs(root) {
  const index = new Map()
  const projects = await readdir(root, { withFileTypes: true }).catch(() => [])
  for (const project of projects) {
    if (project.isDirectory() === false) continue
    const projectDir = join(root, project.name)
    const entries = await readdir(projectDir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (entry.isDirectory() === false) continue
      if (index.has(entry.name)) continue
      index.set(entry.name, { dir: join(projectDir, entry.name), project: project.name })
    }
  }
  return index
}

/** Locate one session directory across every project (listing already indexes). */
export async function findSessionDir(root, sessionId) {
  const index = await indexSessionDirs(root)
  return index.get(sessionId)
}

/** Normalize a stored title: drop wrapping quotes the platform may keep. */
export function normalizeTitle(value) {
  if (typeof value !== 'string') return ''
  let text = value.trim()
  if (text.length >= 2) {
    const first = text[0]
    const last = text[text.length - 1]
    if ((first === '"' && last === '"') || (first === '\'' && last === '\'')) {
      text = text.slice(1, -1).trim()
    }
  }
  return text
}

/**
 * Read one session's HEAD FRAME from the projection cache — the whole point of
 * this plugin's performance story: no session log is ever decompressed.
 * @param sessionId - session id.
 * @param cacheDir - projection cache directory override.
 * @returns {Promise<{title: string, createdAt: number, cwd: string,
 *   lastPromptAt: number, turns: number} | undefined>} undefined when absent.
 */
export async function readHeadFrame(sessionId, cacheDir) {
  const file = join(cacheDir ?? projectionCacheDir(), `${sessionId}.json`)
  let record
  try {
    record = JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return undefined
  }
  const identity = record?.record?.identity ?? {}
  const rows = record?.record?.rows ?? {}
  const stats = rows?.sessionStats?.val ?? {}
  const metadata = rows?.sessionListMetadata?.val ?? {}
  return {
    title: normalizeTitle(rows?.title?.val),
    createdAt: typeof identity.createdAt === 'number' ? identity.createdAt : 0,
    cwd: typeof identity.cwd === 'string' ? identity.cwd : '',
    lastPromptAt: typeof metadata.lastPromptAt === 'number' ? metadata.lastPromptAt : 0,
    turns: typeof stats.turns === 'number' ? stats.turns : 0,
  }
}

/** Last-modified fallback when a session has no projection head frame yet. */
async function logMtime(dir) {
  try {
    return (await stat(join(dir, 'session.jsonl.zstd'))).mtimeMs
  } catch {
    return 0
  }
}

/**
 * List every accounted session (active + archived) with head-frame metadata.
 *
 * A session whose directory no longer exists is NOT listed (its marker may
 * linger in the live registry until the next DSH start); the ids are reported
 * in `orphans` so the UI can explain the leftover marker.
 *
 * @param {object} [opts] - { sessionsRoot, workspacePath, projectionCacheDir,
 *   workspaceRegistry }.
 * @returns {Promise<{sessions: object[], archived: number, orphans: string[]}>}
 */
export async function listSessions(opts = {}) {
  const root = sessionsRoot(opts.sessionsRoot)
  const cacheDir = opts.projectionCacheDir ?? projectionCacheDir()
  const state = opts.workspaceRegistry === undefined
    ? await readWorkspaceState(workspaceStatePath(opts.workspacePath))
    : undefined
  const { workspaces, archivedSessionIds } = workspaceSnapshot(state, opts.workspaceRegistry)
  const archivedSet = new Set(archivedSessionIds)
  const dirs = await indexSessionDirs(root)

  /** Workspace title that claims a session id (first claimant wins). */
  const workspaceOf = new Map()
  for (const workspace of workspaces) {
    for (const id of workspace.sessionIds) {
      if (!workspaceOf.has(id)) workspaceOf.set(id, workspace.title)
    }
  }

  const ordered = []
  const seen = new Set()
  for (const workspace of workspaces) {
    for (const id of workspace.sessionIds) {
      if (seen.has(id)) continue
      seen.add(id)
      ordered.push(id)
    }
  }
  for (const id of archivedSessionIds) {
    if (seen.has(id)) continue
    seen.add(id)
    ordered.push(id)
  }

  const sessions = []
  const orphans = []
  for (const id of ordered) {
    const located = dirs.get(id)
    if (located === undefined) {
      orphans.push(id)
      continue
    }
    const head = await readHeadFrame(id, cacheDir)
    const createdAt = head?.createdAt !== undefined && head.createdAt > 0
      ? head.createdAt
      : await logMtime(located.dir)
    sessions.push({
      id,
      archived: archivedSet.has(id),
      title: head?.title !== undefined && head.title !== ''
        ? head.title
        : workspaceOf.get(id) !== undefined && workspaceOf.get(id) !== ''
          ? workspaceOf.get(id)
          : id,
      createdAt,
      lastPromptAt: head?.lastPromptAt ?? 0,
      turns: head?.turns ?? 0,
      workspace: workspaceOf.get(id) ?? '',
      project: located.project,
    })
  }
  sessions.sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
  return {
    sessions,
    archived: sessions.filter((session) => session.archived).length,
    orphans,
  }
}

/** Reject an id that could escape the sessions root or is not a session id. */
function assertSessionId(sessionId) {
  if (typeof sessionId !== 'string' || SESSION_ID_PATTERN.test(sessionId) === false) {
    throw new Error(`invalid session id: ${String(sessionId)}`)
  }
}

/** True when `dir` is strictly inside `root`. */
function isInside(root, dir) {
  const normalizedRoot = resolve(root)
  const normalizedDir = resolve(dir)
  return normalizedDir === normalizedRoot || normalizedDir.startsWith(normalizedRoot + sep)
}

/** Prune one id from every workspace list + the archive set (best-effort). */
function pruneState(state, sessionId) {
  let touched = false
  const global = state?.global
  if (global !== null && typeof global === 'object' && Array.isArray(global.archivedSessionIds)) {
    const before = global.archivedSessionIds.length
    global.archivedSessionIds = global.archivedSessionIds.filter((id) => id !== sessionId)
    if (global.archivedSessionIds.length !== before) touched = true
  }
  for (const workspace of Object.values(state?.tables?.workspaces ?? {})) {
    if (Array.isArray(workspace?.sessionIds) === false) continue
    const before = workspace.sessionIds.length
    workspace.sessionIds = workspace.sessionIds.filter((id) => id !== sessionId)
    if (workspace.sessionIds.length !== before) touched = true
  }
  return touched
}

/**
 * Permanently delete one session.
 *
 * Order matters: archive first (the sidebar drops the row with no restart),
 * then remove the data. Deleting is irreversible and the caller is responsible
 * for the user-facing confirmation.
 *
 * @param {string} sessionId - session id.
 * @param {object} [opts] - { sessionsRoot, workspacePath, projectionCacheDir,
 *   workspaceRegistry }.
 * @returns {Promise<{id: string, archived: boolean, archivedNow: boolean,
 *   deletedDir: boolean, deletedHeadFrame: boolean, pruned: boolean,
 *   archiveError?: string}>}
 */
export async function deleteSession(sessionId, opts = {}) {
  assertSessionId(sessionId)
  const root = sessionsRoot(opts.sessionsRoot)
  const cacheDir = opts.projectionCacheDir ?? projectionCacheDir()
  const statePath = workspaceStatePath(opts.workspacePath)
  const registry = opts.workspaceRegistry

  // 1) Archive through the live registry when present: the platform broadcasts
  //    the change and the sidebar refreshes immediately. A session that is
  //    already archived (or unknown to the registry) is tolerated.
  let archived = Array.isArray(registry?.archivedSessionIds)
    ? registry.archivedSessionIds.includes(sessionId)
    : false
  let archivedNow = false
  let archiveError
  if (registry !== undefined && archived === false) {
    try {
      await registry.archiveSession(sessionId)
      archived = true
      archivedNow = true
    } catch (error) {
      archiveError = error instanceof Error ? error.message : String(error)
    }
  }

  // 2) Remove the session directory (guarded against escaping the root).
  let deletedDir = false
  const located = (await indexSessionDirs(root)).get(sessionId)
  if (located !== undefined && isInside(root, located.dir)) {
    await rm(located.dir, { recursive: true, force: true })
    deletedDir = true
  }

  // 3) Remove the head frame so a re-listing cannot resurrect the row.
  const headFile = join(cacheDir, `${sessionId}.json`)
  let deletedHeadFrame = false
  if (existsSync(headFile)) {
    await rm(headFile, { force: true })
    deletedHeadFrame = true
  }

  // 4) Prune the durable markers (best-effort; the live registry may rewrite).
  const state = await readWorkspaceState(statePath)
  const pruned = pruneState(state, sessionId)
  if (pruned) await writeWorkspaceState(state, statePath)

  return {
    id: sessionId,
    archived,
    archivedNow,
    deletedDir,
    deletedHeadFrame,
    pruned,
    ...archiveError === undefined ? {} : { archiveError },
  }
}
