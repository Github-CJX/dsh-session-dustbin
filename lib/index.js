/**
 * dsh-session-dustbin — host half.
 *
 * Two mounts, nothing else:
 *   1. the `dsh-session-dustbin` settings namespace, so the GUI's
 *      Settings → 插件 → 可配置 tab serves this plugin's keyed card (the card
 *      has no configuration fields — the namespace exists purely so the card
 *      has a served key);
 *   2. the loopback bridge that lists sessions from their HEAD FRAMES and
 *      permanently deletes one on request.
 *
 * `workspaceRegistry` is required, not optional: it is the live archive state
 * the delete flow must drive so the sidebar row disappears without a restart.
 *
 * @module @local/dsh-session-dustbin
 */

import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'
import z from 'schemastery'
import { DUSTBIN_API, DUSTBIN_NAMESPACE } from './protocol.js'
import { makeDustbinRoutes } from './routes.js'

/** Stable cordis plugin name (matches cordis.patch.yml id). */
export const name = 'dsh-session-dustbin'

/** Services required before the bridge can mount. */
export const inject = ['webServer', 'workspaceRegistry']

/** Mount the settings section and the loopback bridge. */
export function apply(ctx) {
  installSettingsSection(ctx, settingsNamespace(DUSTBIN_NAMESPACE), z.object({}), {}, {
    setSource: () => {},
    onChange: () => {},
  })

  ctx.inject(['webServer'], (webCtx) => {
    const registry = ctx.get('workspaceRegistry')
    const routes = makeDustbinRoutes({
      pingPath: DUSTBIN_API.ping,
      listPath: DUSTBIN_API.list,
      deletePath: DUSTBIN_API.delete,
      workspaceRegistry: registry,
    })
    const disposers = routes.map((route) => webCtx.webServer.register(route))
    return () => {
      for (const dispose of disposers) dispose()
    }
  })
}

export { makeDustbinRoutes } from './routes.js'
export { deleteSession, listSessions, readHeadFrame } from './sessions.js'
