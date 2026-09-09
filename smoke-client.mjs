/**
 * Client-bundle smoke test — run with `node smoke-client.mjs`.
 *
 * Loads the built lib/client.js in a stubbed module-loader/DOM environment and
 * checks that the bundle registers cleanly:
 *   - it calls `window.__ModuleLoader__.load` with the plugin id,
 *   - its factory only requires modules the loader actually provides,
 *   - `apply()` registers the locale dictionaries + the keyed settings card
 *     and installs the sidebar observer,
 *   - the card component renders (stubbed JSX) without throwing,
 *   - the injected CSS is self-registered once.
 *
 * This is not a browser test: it proves the bundle's wiring, not the pixels.
 *
 * @module dsh-session-dustbin/smoke-client
 */

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const BUNDLE = resolve(ROOT, 'lib/client.js')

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

// --- stubs ------------------------------------------------------------------

const styleTags = []
const observers = []
const appended = []
const registeredSlots = []
const localeRegistrations = []
const requires = []

/** Minimal element stand-in. */
function element(tag = 'div') {
  return {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    style: {},
    textContent: '',
    innerHTML: '',
    className: '',
    appendChild(child) { this.children.push(child); appended.push(child); return child },
    remove() {},
    setAttribute() {},
    removeAttribute() {},
    addEventListener() {},
    querySelector() { return null },
    querySelectorAll() { return [] },
    closest() { return null },
  }
}

const head = element('head')
const body = element('body')

globalThis.document = {
  head,
  body,
  createElement: (tag) => element(tag),
  querySelector: () => null,
  querySelectorAll: () => [],
  dispatchEvent: () => true,
}
globalThis.window = {
  alert: () => {},
  confirm: () => true,
  dispatchEvent: () => true,
}
globalThis.KeyboardEvent = class KeyboardEvent {
  constructor(type) { this.type = type }
}
globalThis.MutationObserver = class MutationObserver {
  constructor(callback) { this.callback = callback; observers.push(this) }
  observe(target, options) { this.target = target; this.options = options }
  disconnect() { this.disconnected = true }
}
globalThis.queueMicrotask = (fn) => fn()

const moduleStubs = {
  react: {
    useState: (initial) => [initial, () => {}],
    useCallback: (fn) => fn,
    useEffect: () => {},
    useRef: (initial) => ({ current: initial }),
    createElement: () => null,
  },
  'react/jsx-runtime': {
    Fragment: {},
    jsx: () => null,
    jsxs: () => null,
  },
  'react-dom/client': {
    createRoot: () => ({ render: () => {}, unmount: () => {} }),
  },
  '@deepseek-ai/dsh-client-ui-primitives': {
    RiskConfirmation: () => null,
    IconChevronDownOutline14: () => null,
  },
}

let loaded
globalThis.window.__ModuleLoader__ = {
  load(entry) {
    loaded = entry
  },
}

const requireStub = (id) => {
  requires.push(id)
  const stub = moduleStubs[id]
  if (stub === undefined) throw new Error(`loader has no module "${id}"`)
  return stub
}

// --- load the bundle --------------------------------------------------------

const source = readFileSync(BUNDLE, 'utf8')
check('bundle targets the dsh module loader', source.startsWith('window.__ModuleLoader__.load({'))
check('bundle has no absolute build paths', source.includes('D:\\dsh-work') === false)

// eslint-disable-next-line no-new-func
new Function('window', 'document', 'MutationObserver', 'KeyboardEvent', 'queueMicrotask', source)(
  globalThis.window,
  globalThis.document,
  globalThis.MutationObserver,
  globalThis.KeyboardEvent,
  globalThis.queueMicrotask,
)

check('loader received the plugin id', loaded?.id === '@local/dsh-session-dustbin', loaded?.id)

const exportsObject = loaded.factory(requireStub)
check('factory requires only loader-provided modules', requires.every((id) => id in moduleStubs), requires.join(', '))
check('factory exports apply()', typeof exportsObject.apply === 'function')
check('factory declares the required client services', Array.isArray(exportsObject.inject)
  && exportsObject.inject.includes('slots')
  && exportsObject.inject.includes('locale')
  && exportsObject.inject.includes('connection'), JSON.stringify(exportsObject.inject))

// --- run apply() against a stub client context ------------------------------

const ctx = {
  effect: (fn) => { const dispose = fn(); return dispose },
  get: (name) => (name === 'connection' ? { isLoopback: true } : undefined),
  on: () => () => {},
  locale: {
    register: (ns, dicts) => {
      localeRegistrations.push({ ns, locales: Object.keys(dicts) })
      return () => {}
    },
  },
  slots: {
    inject: (name, register) => register(),
    register: (definition, component) => {
      registeredSlots.push({ definition, component })
      return () => {}
    },
  },
}

exportsObject.apply(ctx)

check('locale dictionaries are registered for zh + en', localeRegistrations.length === 1
  && localeRegistrations[0].ns === 'dsh-session-dustbin'
  && localeRegistrations[0].locales.join(',') === 'zh,en', JSON.stringify(localeRegistrations))

const card = registeredSlots[0]
check('settings card is registered', card !== undefined)
check('card targets the keyed plugin slot', card?.definition?.name === 'settings.plugin.item'
  && card?.definition?.key === 'dsh-session-dustbin', JSON.stringify(card?.definition))
check('card receives a loopback fetch face', typeof card?.definition?.inject?.().fetchFn === 'function')
check('sidebar observer is installed', observers.length === 1 && observers[0].target === body
  && observers[0].options?.subtree === true)

// Two <style> tags are expected: the scoped card CSS module and the injected
// danger-hover rule for the cloned menu item.
const styles = head.children.filter((node) => node.tagName === 'STYLE')
check('scoped card CSS is self-injected once',
  styles.filter((tag) => tag.dataset.pluginCss !== undefined).length === 1,
  `styles=${styles.length}`)
check('menu danger-hover rule is injected once',
  styles.filter((tag) => tag.dataset.dshSessionDustbinCss !== undefined).length === 1,
  `styles=${styles.length}`)

// --- render the card (stubbed JSX) -----------------------------------------

const face = card.definition.inject()
const props = {
  ...face,
  t: (key) => key,
  fetchFn: () => Promise.reject(new Error('no bridge in smoke test')),
}
let renderError
try {
  card.component(props)
} catch (error) {
  renderError = error
}
check('card component renders without throwing', renderError === undefined, renderError?.stack)

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
