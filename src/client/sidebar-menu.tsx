/**
 * Left-sidebar session-menu injection: adds 「删除会话」 next to the platform's
 * 重命名 / 分支会话 / 归档会话 items.
 *
 * Why DOM injection: the session-row menu is a hard-coded array inside
 * `@deepseek-ai/dsh-client-ui-workspace` with no slot and no delete RPC, so an
 * external plugin cannot register an item. The platform's Menu primitive does
 * publish a stable DOM contract, which this module targets:
 *
 *   portal list      → div[role="menu"] (top level; submenus live inside
 *                      div[class*="itemWrap"] and are skipped)
 *   item viewport    → div[role="presentation"]  (the scroll body)
 *   one item         → div[class*="itemWrap"] > button[role="menuitem"]
 *                      > span[class*="itemIcon"] + span[class*="itemLabel"]
 *   the acting row   → [role="treeitem"][class*="menuOpen"]  (only the row
 *                      whose menu is open carries the menuOpen class)
 *
 * The injected item is a deep clone of the LAST platform item (归档会话), so it
 * inherits the exact layout/hover styling; only the label, icon, colour and
 * click handler change.
 *
 * @module dsh-session-dustbin/client/sidebar-menu
 */

import { useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RiskConfirmation } from '@deepseek-ai/dsh-client-ui-primitives'
import { DUSTBIN_API, type DeleteResult, type ListResult, type SessionRow } from './protocol.ts'
import { en, makeCopy, zh, type DustbinCopy } from './locales.ts'

/** Marker attribute on the injected menu item (idempotence + debugging). */
const INJECTED_ATTR = 'data-dsh-session-dustbin'

/**
 * The platform's own `IconTrashOutline16` markup (same path data as
 * `@deepseek-ai/dsh-client-ui-primitives`), so the injected item's icon is
 * pixel-identical to every other menu icon instead of a hand-drawn lookalike.
 */
const TRASH_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14.4782 4.84067L14.2138 10.1152C14.1102 12.1872 14.067 13.0115 13.3866 13.9607C13.1044 14.3546 12.7498 14.6912 12.3424 14.9535C11.8239 15.2872 11.2415 15.4316 10.5585 15.4998C9.88727 15.5668 9.04946 15.5656 7.99998 15.5656C6.95051 15.5656 6.1127 15.5668 5.44142 15.4998C4.75851 15.4316 4.17602 15.2872 3.65753 14.9535C3.25012 14.6912 2.89559 14.3546 2.61332 13.9607C1.93296 13.0115 1.88979 12.1872 1.78619 10.1152L1.52179 4.84067L2.89006 4.77277L3.15343 10.0463C3.26221 12.2218 3.32452 12.6015 3.72646 13.1624C3.90825 13.4161 4.13686 13.6334 4.39927 13.8023C4.66204 13.9714 5.00263 14.0792 5.57825 14.1367C6.16562 14.1953 6.92298 14.1963 7.99998 14.1963C9.07699 14.1963 9.83434 14.1953 10.4217 14.1367C10.9973 14.0792 11.3379 13.9714 11.6007 13.8023C11.8631 13.6334 12.0917 13.4161 12.2735 13.1624C12.6755 12.6015 12.7378 12.2218 12.8465 10.0463L13.1099 4.77277L14.4782 4.84067ZM5.43011 6.22849H6.7994V11.3909H5.43011V6.22849ZM9.20056 6.22849H10.5699V11.3909H9.20056V6.22849ZM8.53597 0.434431C9.17976 0.434431 9.6522 0.426926 10.0966 0.571258C10.2357 0.616451 10.3717 0.672554 10.502 0.738948C10.9182 0.951107 11.2464 1.29099 11.7015 1.74612L12.4978 2.54136H15.3742V3.91169H0.625732V2.54136H3.50218L4.29845 1.74612C4.75358 1.29099 5.08174 0.951107 5.49801 0.738948C5.62831 0.672554 5.76425 0.616451 5.90334 0.571258C6.34776 0.426926 6.82021 0.434431 7.46399 0.434431H8.53597ZM7.46399 1.80476C6.73208 1.80476 6.51641 1.81187 6.32617 1.87369C6.25545 1.89667 6.18668 1.92533 6.12041 1.95907C5.96398 2.03878 5.82348 2.16253 5.44142 2.54136H10.5585C10.1765 2.16253 10.036 2.03878 9.87955 1.95907C9.81329 1.92533 9.74452 1.89667 9.6738 1.87369C9.48356 1.81187 9.26789 1.80476 8.53597 1.80476H7.46399Z" fill="currentColor"/></svg>'

/**
 * Platform `Menu.module.css` `.danger` rules, re-expressed for our cloned
 * button (we cannot borrow the hashed class). Specificity beats
 * `.item:hover:not(:disabled)` so the danger hover fill actually wins.
 */
const DANGER_STYLE_ID = 'dsh-session-dustbin-menu-danger'
const DANGER_CSS = `button[${INJECTED_ATTR}]:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger);}`

/** Inject the danger-hover rule once. */
function ensureDangerStyle(): void {
  if (typeof document === 'undefined') return
  if (document.querySelector(`style[data-dsh-session-dustbin-css="${DANGER_STYLE_ID}"]`) !== null) return
  const tag = document.createElement('style')
  tag.dataset.dshSessionDustbinCss = DANGER_STYLE_ID
  tag.textContent = DANGER_CSS
  document.head.appendChild(tag)
}

/** Live injection counters, surfaced by the settings card as a status line. */
export interface MenuInjectionStatus {
  /** Session menus recognised so far. */
  observed: number
  /** Items successfully appended. */
  injected: number
  /** Last failure message ('' when none). */
  lastError: string
}

/** Shared status snapshot (mutated in place so React readers stay live). */
export const menuInjectionStatus: MenuInjectionStatus = { observed: 0, injected: 0, lastError: '' }

/** Item buttons inside a menu list. */
function menuButtons(scope: Element): HTMLButtonElement[] {
  return Array.from(scope.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'))
}

/** The session row whose menu is currently open (only it carries menuOpen). */
function openSessionRow(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="treeitem"][class*="menuOpen"]')
}

/** Row title captured at injection time (the row DOM carries no session id). */
function rowTitle(row: HTMLElement | null): string {
  return row?.querySelector<HTMLElement>('[class*="title"]')?.textContent?.trim() ?? ''
}

/**
 * Whether a top-level menu belongs to a session row.
 * Requires the open session row plus the platform's own rename + archive/fork
 * entries, so workspace/group menus (which also use the same primitive) are
 * never touched.
 */
function isSessionMenu(root: HTMLElement): boolean {
  if (root.closest('[class*="itemWrap"]') !== null) return false
  if (openSessionRow() === null) return false
  const labels = menuButtons(root).map((button) => (button.textContent ?? '').trim())
  if (labels.length < 2) return false
  const hasRename = labels.some((label) => /重命名|Rename/i.test(label))
  const hasArchiveOrFork = labels.some((label) => /归档|Archive|分支|分叉|Fork/i.test(label))
  return hasRename && hasArchiveOrFork
}

/** The scroll body holding the items (portal menus render it as presentation). */
function itemViewport(root: HTMLElement): HTMLElement | null {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>('div[role="presentation"]'))
  const declared = candidates.find((candidate) => menuButtons(candidate).length > 0)
  if (declared !== undefined) return declared
  // Fallback for a markup change: the deepest element that still contains
  // every item button is the list body.
  const buttons = menuButtons(root)
  const first = buttons[0]
  if (first === undefined) return null
  let node: HTMLElement | null = first.parentElement
  while (node !== null && node !== root && menuButtons(node).length === buttons.length) {
    if (node.parentElement === null || menuButtons(node.parentElement).length !== buttons.length) return node
    node = node.parentElement
  }
  return node === root ? root : node
}

/** Deepest leaf span carrying text — fallback when itemLabel is not findable. */
function leafTextSpan(button: HTMLElement): HTMLElement | null {
  const spans = Array.from(button.querySelectorAll<HTMLElement>('span'))
    .filter((span) => span.children.length === 0 && (span.textContent ?? '').trim() !== '')
  return spans.length === 0 ? null : spans[spans.length - 1]
}

/** Close the open menu the way the primitive expects (document Escape). */
function closeMenu(): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
}

/**
 * Pick the copy bundle for the language the platform menu is rendered in.
 * The injected item lives outside the slot/locale props plumbing, so the
 * active language is read from the platform's own labels (the dictionary set
 * ships both languages; the platform only renders zh or en).
 * @param labels - platform menu item labels already in the DOM.
 * @returns zh copy for a CJK menu, en copy otherwise.
 */
function copyForLabels(labels: string[]): DustbinCopy {
  const cjk = labels.some((label) => /[\u3400-\u9fff]/.test(label))
  return makeCopy(() => (cjk ? zh : en) as unknown as Record<string, string>)
}

/** Same-origin bridge fetch, bound at install time. */
type BridgeFetch = typeof fetch

/** Resolve the acting session id by its row title through the list bridge. */
async function resolveSessionId(fetchFn: BridgeFetch, title: string): Promise<string | undefined> {
  if (title === '') return undefined
  const response = await fetchFn(DUSTBIN_API.list, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  if (response.ok !== true) return undefined
  const body = await response.json() as ListResult
  if (body.ok !== true) return undefined
  const sessions: SessionRow[] = body.sessions ?? []
  const exact = sessions.find((session) => session.title === title)
  if (exact !== undefined) return exact.id
  const prefix = title.slice(0, 20)
  return sessions.find((session) => session.title.startsWith(prefix))?.id
}

/** POST the delete; returns '' on success or a human-readable failure. */
async function performDelete(fetchFn: BridgeFetch, sessionId: string): Promise<string> {
  try {
    const response = await fetchFn(DUSTBIN_API.delete, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    })
    if (response.ok !== true) return `HTTP ${response.status}`
    const body = await response.json() as DeleteResult
    if (body.ok !== true) return body.message ?? 'delete failed'
    return ''
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

// --- DSH-style confirmation modal (React; falls back to window.confirm) ------

/** Mount a RiskConfirmation modal and resolve with the user's choice. */
function confirmViaReact(copy: DustbinCopy, title: string): Promise<boolean> | undefined {
  let root: Root
  const host = document.createElement('div')
  try {
    document.body.appendChild(host)
    root = createRoot(host)
  } catch {
    host.remove()
    return undefined
  }
  return new Promise<boolean>((resolve) => {
    const dismiss = (result: boolean) => {
      root.unmount()
      host.remove()
      resolve(result)
    }
    const Dialog = () => {
      const [acknowledged, setAcknowledged] = useState(false)
      return (
        <RiskConfirmation
          open={true}
          title={copy.raw('confirm.title')}
          description={copy.t('menu.confirmBody', { name: title })}
          acknowledgeLabel={copy.raw('confirm.ack')}
          cancelLabel={copy.raw('confirm.cancel')}
          confirmLabel={copy.raw('confirm.confirm')}
          acknowledged={acknowledged}
          onAcknowledgedChange={setAcknowledged}
          onCancel={() => { dismiss(false) }}
          onConfirm={() => { dismiss(true) }}
        />
      )
    }
    root.render(<Dialog />)
  })
}

/** Ask the user to confirm (platform modal when available). */
async function confirmDelete(copy: DustbinCopy, title: string): Promise<boolean> {
  const modal = confirmViaReact(copy, title)
  if (modal !== undefined) return await modal
  return window.confirm(copy.t('menu.confirmBody', { name: title }))
}

/** Build the injected item from the platform's last menu item. */
function buildItem(
  template: HTMLButtonElement,
  copy: DustbinCopy,
  onSelect: () => void,
): HTMLElement | undefined {
  const wrap = template.parentElement?.cloneNode(true) as HTMLElement | null
  if (wrap === null) return undefined
  const button = wrap.querySelector<HTMLButtonElement>('button[role="menuitem"]')
  if (button === null) return undefined
  button.removeAttribute('aria-haspopup')
  button.removeAttribute('aria-expanded')
  button.setAttribute(INJECTED_ATTR, '1')
  // Platform Menu.module.css `.danger`: error label + error icon; the hover
  // fill comes from the injected rule (see ensureDangerStyle).
  button.style.color = 'var(--dsw-alias-state-error-primary, #e5484d)'
  const label = button.querySelector<HTMLElement>('[class*="itemLabel"]') ?? leafTextSpan(button)
  if (label !== null) label.textContent = copy.raw('menu.item')
  const icon = button.querySelector<HTMLElement>('[class*="itemIcon"]')
  if (icon !== null) {
    icon.style.color = 'var(--dsw-alias-state-error-primary, #e5484d)'
    icon.innerHTML = TRASH_SVG
  } else {
    const span = document.createElement('span')
    span.className = 'dsh-session-dustbin-menu-icon'
    span.style.color = 'var(--dsw-alias-state-error-primary, #e5484d)'
    span.innerHTML = TRASH_SVG
    button.prepend(span)
  }
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    onSelect()
  })
  return wrap
}

/**
 * Install the MutationObserver-driven menu injection.
 * @param fetchFn - loopback fetch bound by the client entry.
 * @returns a disposer removing the observer.
 */
export function installSidebarMenu(fetchFn: BridgeFetch): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
  ensureDangerStyle()

  /** Handle one recognised menu (async work is fire-and-forget). */
  const injectInto = (root: HTMLElement, title: string) => {
    const viewport = itemViewport(root)
    if (viewport === null) return
    if (viewport.querySelector(`[${INJECTED_ATTR}]`) !== null) return
    const buttons = menuButtons(viewport)
    const template = buttons[buttons.length - 1]
    if (template === undefined) return
    const copy = copyForLabels(buttons.map((button) => (button.textContent ?? '').trim()))
    menuInjectionStatus.observed += 1
    const wrap = buildItem(template, copy, () => {
      void (async () => {
        closeMenu()
        if (await confirmDelete(copy, title === '' ? copy.raw('menu.item') : title) !== true) return
        const sessionId = await resolveSessionId(fetchFn, title)
        if (sessionId === undefined) {
          window.alert(copy.raw('action.locateFailed'))
          return
        }
        const failure = await performDelete(fetchFn, sessionId)
        if (failure !== '') {
          menuInjectionStatus.lastError = failure
          window.alert(copy.t('action.deleteFailed', { message: failure }))
          return
        }
        menuInjectionStatus.lastError = ''
      })()
    })
    if (wrap === undefined) return
    viewport.appendChild(wrap)
    menuInjectionStatus.injected += 1
  }

  /** One sweep: inject into every open session menu that lacks the item. */
  const sweep = () => {
    const menus = Array.from(document.querySelectorAll<HTMLElement>('div[role="menu"]'))
    if (menus.length === 0) return
    const row = openSessionRow()
    const title = rowTitle(row)
    for (const menu of menus) {
      try {
        if (isSessionMenu(menu) === false) continue
        injectInto(menu, title)
      } catch (error) {
        menuInjectionStatus.lastError = error instanceof Error ? error.message : String(error)
      }
    }
  }

  let scheduled = false
  const observer = new MutationObserver(() => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      sweep()
    })
  })
  observer.observe(document.body, { childList: true, subtree: true })

  return () => {
    observer.disconnect()
  }
}
