/**
 * Wire contract mirror of lib/protocol.js — inlined into the client bundle.
 * @module dsh-session-dustbin/client/protocol
 */

/** Settings namespace this plugin owns (the keyed settings card's key). */
export const DUSTBIN_NAMESPACE = 'dsh-session-dustbin'

/** Loopback bridge routes (host: lib/routes.js). */
export const DUSTBIN_API = {
  ping: '/api/dsh-session-dustbin/ping',
  list: '/api/dsh-session-dustbin/sessions/list',
  delete: '/api/dsh-session-dustbin/sessions/delete',
}

/** One session row as the host lists it (head frame only). */
export interface SessionRow {
  /** Stable session id. */
  id: string
  /** Whether the session is in the registry-global archive set. */
  archived: boolean
  /** Head-frame title (falls back to the workspace title, then the id). */
  title: string
  /** Epoch ms; from the head frame, falling back to the log's mtime. */
  createdAt: number
  /** Last user prompt time from the head frame (0 when unknown). */
  lastPromptAt: number
  /** Completed turns from the head frame (0 when unknown). */
  turns: number
  /** Owning workspace title ('' when unaccounted). */
  workspace: string
  /** Project directory name under the sessions root. */
  project: string
}

/** Response of the list route. */
export interface ListResult {
  ok: boolean
  sessions?: SessionRow[]
  /** Count of archived rows in `sessions`. */
  archived?: number
  /** Archived ids whose session directory is already gone (leftover markers). */
  orphans?: string[]
  message?: string
  code?: string
}

/** Response of the delete route. */
export interface DeleteResult {
  ok: boolean
  id?: string
  archived?: boolean
  archivedNow?: boolean
  deletedDir?: boolean
  deletedHeadFrame?: boolean
  pruned?: boolean
  archiveError?: string
  message?: string
  code?: string
}

/** Response of the ping route. */
export interface PingResult {
  ok: boolean
  plugin?: string
  version?: number
  registry?: boolean
  sessionsRoot?: string
  headFrameDir?: string
}
