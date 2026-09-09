/**
 * The /api/dsh-session-dustbin route family: a loopback-fenced bridge for the
 * plugin's own settings card and for the sidebar menu injection.
 *
 * There is no conversation-content route: this plugin deliberately never
 * decodes session logs, so the browser can only list head frames and delete.
 * Every handler is same-origin + loopback fenced (a remote browser cannot
 * reach the local session store), and delete validates the id shape and the
 * resolved path before touching the filesystem.
 *
 * @module @local/dsh-session-dustbin/routes
 */

import { deleteSession, listSessions, projectionCacheDir, sessionsRoot } from './sessions.js'
import { SESSION_ID_PATTERN } from './protocol.js'

/** Cap on JSON request bodies (these ops carry a session id and nothing else). */
const MAX_JSON_BODY_BYTES = 64 * 1024

/** Loopback literal check plus browser same-origin markers. */
export function isLoopbackRequest(request) {
  const address = request.socket?.remoteAddress
  if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') return false
  const host = request.headers?.host
  if (typeof host !== 'string') return false
  let hostUrl
  try {
    hostUrl = new URL(`http://${host}`)
  } catch {
    return false
  }
  if (hostUrl.hostname !== '127.0.0.1' && hostUrl.hostname !== 'localhost' && hostUrl.hostname !== '[::1]') return false
  if (request.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = request.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === hostUrl.host
  } catch {
    return false
  }
}

/** One JSON response. */
export function writeJson(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

/** Read a JSON request body (undefined when too large or unparseable). */
export async function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > maxBytes) return undefined
    chunks.push(buffer)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof parsed === 'object' && parsed !== null ? parsed : undefined
  } catch {
    return undefined
  }
}

/**
 * Build the plugin's bridge routes.
 * @param {object} deps - { pingPath, listPath, deletePath, workspaceRegistry,
 *   sessionsRoot?, workspacePath?, projectionCacheDir? }.
 * @returns {Array<object>} webServer route registrations.
 */
export function makeDustbinRoutes(deps) {
  /** Fence + method gate; returns false when the response was already sent. */
  const guard = (req, res, method) => {
    if (!isLoopbackRequest(req)) {
      writeJson(res, 403, { ok: false, code: 'forbidden', message: 'loopback-only bridge' })
      return false
    }
    if (req.method !== method) {
      writeJson(res, 405, { ok: false, code: 'method-not-allowed', message: `use ${method}` })
      return false
    }
    return true
  }

  /** Shared opts for the session operations. */
  const sessionOpts = () => ({
    sessionsRoot: deps.sessionsRoot,
    workspacePath: deps.workspacePath,
    projectionCacheDir: deps.projectionCacheDir,
    workspaceRegistry: deps.workspaceRegistry,
  })

  return [
    {
      kind: 'exact',
      path: deps.pingPath,
      handler: async (req, res) => {
        if (!guard(req, res, 'GET')) return
        writeJson(res, 200, {
          ok: true,
          plugin: 'dsh-session-dustbin',
          version: 2,
          registry: deps.workspaceRegistry !== undefined,
          sessionsRoot: sessionsRoot(deps.sessionsRoot),
          headFrameDir: projectionCacheDir(deps.projectionCacheDir),
        })
      },
    },
    {
      kind: 'exact',
      path: deps.listPath,
      handler: async (req, res) => {
        if (!guard(req, res, 'POST')) return
        try {
          const listed = await listSessions(sessionOpts())
          writeJson(res, 200, { ok: true, ...listed })
        } catch (error) {
          writeJson(res, 200, {
            ok: false,
            code: 'list-failed',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      },
    },
    {
      kind: 'exact',
      path: deps.deletePath,
      handler: async (req, res) => {
        if (!guard(req, res, 'POST')) return
        const body = await readJsonBody(req)
        if (body === undefined) {
          writeJson(res, 200, { ok: false, code: 'bad-request', message: 'unreadable JSON body' })
          return
        }
        const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
        if (SESSION_ID_PATTERN.test(sessionId) === false) {
          writeJson(res, 200, { ok: false, code: 'bad-session-id', message: `invalid session id: ${sessionId}` })
          return
        }
        try {
          const result = await deleteSession(sessionId, sessionOpts())
          writeJson(res, 200, { ok: true, ...result })
        } catch (error) {
          writeJson(res, 200, {
            ok: false,
            code: 'delete-failed',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      },
    },
  ]
}
