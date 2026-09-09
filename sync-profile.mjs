/**
 * Install / re-sync this plugin into a DSH desktop profile — run with
 * `node sync-profile.mjs` (or `node sync-profile.mjs --profile <dir>`).
 *
 * What it does, idempotently:
 *   1. mirrors this project (minus node_modules/.git) into
 *      `~/.dsh/plugins/dsh-session-dustbin` — the source directory the profile
 *      dependency points at;
 *   2. registers the plugin in the profile's package.json: the
 *      `@local/dsh-session-dustbin` file: dependency and the
 *      `dsh.profile.bundles` entry (this is what serves the client half);
 *   3. runs `pnpm install` in the profile. WHY: pnpm `file:` dependencies
 *      install as a COPY of the plugin directory, and DSH loads the plugin from
 *      THAT copy — editing the plugin directory alone never reaches the app;
 *   4. verifies the copy contains lib/index.js + lib/client.js.
 *
 * Afterwards DSH Desktop must be restarted (a bundle-list change is read at
 * boot); the web GUI then needs a page reload.
 *
 * @module dsh-session-dustbin/sync-profile
 */

import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const flagAt = process.argv.indexOf('--profile')
const profileArg = flagAt >= 0 ? process.argv[flagAt + 1] : undefined
const PROFILE = resolve(profileArg ?? join(homedir(), '.dsh', 'profiles', 'desktop'))
const PLUGINS = resolve(PROFILE, '..', '..', 'plugins')
const TARGET = resolve(PLUGINS, 'dsh-session-dustbin')
const COPY = resolve(PROFILE, 'node_modules', '@local', 'dsh-session-dustbin')
const PACKAGE_NAME = '@local/dsh-session-dustbin'
const DEP_SPEC = 'file:../../plugins/dsh-session-dustbin'

/** Abort with a message. */
function fail(message) {
  console.error(`[sync-profile] ${message}`)
  process.exit(1)
}

if (statSync(PROFILE, { throwIfNoEntry: false })?.isDirectory() !== true) {
  fail(`profile not found: ${PROFILE}`)
}
if (statSync(join(ROOT, 'lib', 'index.js'), { throwIfNoEntry: false })?.isFile() !== true) {
  fail('lib/index.js missing — run `node build-client.mjs` from the project root first')
}
if (statSync(join(ROOT, 'lib', 'client.js'), { throwIfNoEntry: false })?.isFile() !== true) {
  fail('lib/client.js missing — run `node build-client.mjs` first')
}

console.log(`[sync-profile] project : ${ROOT}`)
console.log(`[sync-profile] plugins : ${TARGET}`)
console.log(`[sync-profile] profile : ${PROFILE}`)

// 1) Mirror the project into the plugins directory (drop the old copy first so
//    files deleted upstream cannot linger).
rmSync(TARGET, { recursive: true, force: true })
cpSync(ROOT, TARGET, {
  recursive: true,
  force: true,
  filter: (source) => {
    const name = source.slice(ROOT.length + 1)
    return name !== 'node_modules' && name !== '.git' && name !== 'node_modules\\' && name !== 'node_modules/'
  },
})
console.log('[sync-profile] mirrored plugin sources')

// 2) Register the dependency + bundle entry in the profile package.json.
const packageFile = join(PROFILE, 'package.json')
const pkg = JSON.parse(readFileSync(packageFile, 'utf8'))
let changed = false
pkg.dependencies ??= {}
if (pkg.dependencies[PACKAGE_NAME] !== DEP_SPEC) {
  pkg.dependencies[PACKAGE_NAME] = DEP_SPEC
  changed = true
}
pkg.dsh ??= {}
pkg.dsh.profile ??= {}
pkg.dsh.profile.bundles ??= []
if (pkg.dsh.profile.bundles.includes(PACKAGE_NAME) === false) {
  pkg.dsh.profile.bundles.push(PACKAGE_NAME)
  changed = true
}
if (changed) {
  writeFileSync(packageFile, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  console.log('[sync-profile] registered the dependency + bundle entry in package.json')
} else {
  console.log('[sync-profile] package.json already registered')
}

// 3) Reinstall so the profile copy is refreshed from the plugin directory.
rmSync(COPY, { recursive: true, force: true })
console.log('[sync-profile] running pnpm install (offline first)…')

/**
 * Run pnpm without a shell: invoke the pnpm JS entry through the current Node
 * when it is resolvable next to the profile, else fall back to the PATH binary.
 * (Spawning `pnpm` with `shell: true` + args triggers a Node 24 deprecation
 * warning and does not escape arguments.)
 */
function pnpmInstall(extraArgs) {
  const candidates = [
    join(PROFILE, 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'),
    join(PROFILE, '..', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'),
  ]
  const entry = candidates.find((candidate) => statSync(candidate, { throwIfNoEntry: false })?.isFile() === true)
  if (entry !== undefined) {
    return spawnSync(process.execPath, [entry, 'install', ...extraArgs], { cwd: PROFILE, stdio: 'inherit' })
  }
  return spawnSync('pnpm', ['install', ...extraArgs], {
    cwd: PROFILE,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
}

let run = pnpmInstall(['--offline'])
if (run.status !== 0) {
  console.log('[sync-profile] offline install failed — retrying with the registry')
  run = pnpmInstall([])
}
if (run.status !== 0) fail(`pnpm install failed (exit ${run.status ?? 'null'})`)

// 4) Verify the installed copy.
if (existsSync(join(COPY, 'lib', 'index.js')) === false) {
  fail(`profile copy missing lib/index.js: ${COPY}`)
}
if (existsSync(join(COPY, 'lib', 'client.js')) === false) {
  fail(`profile copy missing lib/client.js: ${COPY}`)
}
const hostFiles = readdirSync(join(TARGET, 'lib')).filter((file) => file.endsWith('.js'))
const copiedFiles = readdirSync(join(COPY, 'lib')).filter((file) => file.endsWith('.js'))
const missing = hostFiles.filter((file) => copiedFiles.includes(file) === false)
if (missing.length > 0) fail(`copy incomplete, missing: ${missing.join(', ')}`)

console.log('[sync-profile] OK — now restart DSH Desktop, then reload the web GUI.')
