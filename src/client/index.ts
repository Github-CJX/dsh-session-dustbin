/**
 * Browser-half entry for dsh-session-dustbin — runs inside the dsh web GUI.
 *
 * Registers the locale dictionaries, the keyed settings card in the official
 * `settings.plugin.item` slot (Settings → 插件 → 可配置), and — on loopback
 * browsers only — the sidebar session-menu injection that adds 「删除会话」
 * next to the platform's 重命名 / 分支会话 / 归档会话.
 *
 * Failure policy: every registration is guarded and logged, never thrown — an
 * external plugin must not take the GUI down.
 *
 * @module dsh-session-dustbin/client
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-store'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
// Type-only pulls: the locale seat and the slot merge tables.
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { en, zh, type DustbinLocaleKey } from './locales.ts'
import { DustbinCard, type DustbinCardFace } from './DustbinCard.tsx'
import { installSidebarMenu } from './sidebar-menu.tsx'

/** Locale namespace this plugin owns. */
const NS = 'dsh-session-dustbin'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** dsh-session-dustbin surface copy. */
    'dsh-session-dustbin': DustbinLocaleKey
  }

  interface SlotMap {
    /**
     * The official plugin-configuration slot the Settings → Plugins →
     * Configurable tab declares and renders, keyed by the settings namespace
     * the card belongs to. The host half registers the namespace so this card
     * has a served key.
     */
    'settings.plugin.item': { kind: 'keyed'; scope: 'root'; owner: DustbinPluginItemOwnerProps }
  }
}

/** Owner share of a plugin card (the section supplies nothing). */
export interface DustbinPluginItemOwnerProps {
  /** Marker field: card owner props are intentionally empty. */
  children?: never
}

/** Required services (fiber inject waiting — the runtime must be up first). */
export const inject = ['slots', 'locale', 'connection']

/**
 * Mount the settings card and the sidebar menu injection.
 * @param ctx - client root context (services: slots, locale, connection).
 */
export function apply(ctx: ClientContext): void {
  try {
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-session-dustbin: dictionaries')
  } catch (error) {
    console.warn('[dsh-session-dustbin] locale registration failed:', error)
  }

  const connection = ctx.get('connection') as ConnectionHandle | undefined
  const loopback = connection?.isLoopback === true
  // Every bridge route is loopback-fenced host-side; a remote browser gets a
  // failing face instead of reaching the local session store.
  const bridgeFetch: typeof fetch = loopback
    ? (input, init) => fetch(input, init)
    : () => { throw new Error('dsh-session-dustbin bridge is loopback-only') }

  try {
    ctx.slots.inject('settings.plugin.item', () => ctx.slots.register({
      name: 'settings.plugin.item',
      key: NS,
      order: 40,
      locale: NS,
      inject: (): DustbinCardFace => ({ fetchFn: bridgeFetch }),
    }, DustbinCard))
  } catch (error) {
    console.warn('[dsh-session-dustbin] settings card registration failed:', error)
  }

  if (loopback) {
    try {
      const dispose = installSidebarMenu(bridgeFetch)
      ctx.effect(() => dispose, 'dsh-session-dustbin: sidebar menu injection')
    } catch (error) {
      console.warn('[dsh-session-dustbin] sidebar menu injection failed:', error)
    }
  }
}
