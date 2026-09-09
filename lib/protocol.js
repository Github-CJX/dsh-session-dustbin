/**
 * Wire contract shared by the host and browser halves of dsh-session-dustbin.
 *
 * Pure constants only — the client bundle inlines this module, so nothing here
 * may touch Node APIs.
 *
 * @module @local/dsh-session-dustbin/protocol
 */

/** Settings namespace this plugin owns (the keyed settings card's key). */
export const DUSTBIN_NAMESPACE = 'dsh-session-dustbin'

/**
 * Loopback bridge routes (host: lib/routes.js, client: src/client/protocol.ts).
 * Every route is same-origin + loopback fenced on the host.
 */
export const DUSTBIN_API = {
  /** Diagnostics: is the host half mounted and where does it read from? */
  ping: '/api/dsh-session-dustbin/ping',
  /** List sessions with head-frame metadata (title / createdAt / archived). */
  list: '/api/dsh-session-dustbin/sessions/list',
  /** Permanently delete one session (archive first, then remove its data). */
  delete: '/api/dsh-session-dustbin/sessions/delete',
}

/**
 * Conservative session-id shape accepted by the delete route. The platform
 * mints ids like `session-<uuid>`; the pattern also keeps any path separator,
 * `..`, or absolute path out of the filesystem join.
 */
export const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
