import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const SOURCE = await readFile(fileURLToPath(new URL('../src/client.js', import.meta.url)), 'utf8')

test('client artifact is a classic script: no module syntax escapes the IIFE', () => {
  // The topics-memory/anysearch precedent: guard on the global, then load.
  assert.match(SOURCE, /globalThis\.__ModuleLoader__/)
  assert.match(SOURCE, /loader\.load\(\{/)
  assert.doesNotMatch(SOURCE, /(^|\n)\s*import\s/)
  assert.doesNotMatch(SOURCE, /(^|\n)\s*export\s/)
  // A `require('react')` factory is the sanctioned React source.
  assert.match(SOURCE, /require\('react'\)/)
})

test('client artifact parses as JavaScript (the artifact ships as-is)', async () => {
  // The 0.10.1/0.10.2 lesson: regex tests above never parse the file, tsc only
  // copies it, and a stray backtick inside the PANEL_CSS template literal
  // shipped a SyntaxError to every browser (`import failed`, entry dead, no
  // sidebar entry). The host serves the file byte-for-byte, so the shipped
  // source itself must compile. node:module has no parse API, so spawn
  // `node --check` on a temp copy of the exact source under test.
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const dir = await mkdtemp(join(tmpdir(), 'llm-stats-syntax-'))
  try {
    const artifact = join(dir, 'client.js')
    await writeFile(artifact, SOURCE)
    await promisify(execFile)(process.execPath, ['--check', artifact])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('client artifact registers the sanctioned slots with the package id', () => {
  assert.match(SOURCE, /const PACKAGE = '@aiwayds\/dsh-llm-stats'/)
  assert.match(SOURCE, /id: PACKAGE/)
  assert.match(SOURCE, /ctx\.slots\.inject\('main'/)
  assert.match(SOURCE, /ctx\.slots\.inject\('sidebar\.panellist'/)
  // The `main` slot registration is keyed with the panel id (host selectPanel pair).
  assert.match(SOURCE, /key: PANEL_ID/)
})

test('client artifact covers the six shipped ranges and keeps chrome on theme tokens', () => {
  for (const key of ['day', 'week', 'month', '3m', '6m', '12m']) {
    assert.ok(SOURCE.includes(`'${key}'`), `range ${key} missing`)
  }
  // 0.10.5: the 35 literal hexes are the panel-owned chart palette (16
  // palette entries + series/hit/area colors + dark slice stroke); chrome
  // (text/border/background) still reads host tokens via `--dsw-alias-`.
  const colorLiterals = SOURCE.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
  assert.ok(colorLiterals.length >= 30, `chart palette literals missing: ${colorLiterals.length}`)
  assert.match(SOURCE, /--dsw-alias-/)
})

test('client artifact never polls: loads happen on open and manual refresh only', () => {
  assert.doesNotMatch(SOURCE, /setInterval/)
  assert.match(SOURCE, /onClick: \(\) => load\(range\)/)
})

test('zh and en dictionaries carry identical key sets', () => {
  const zhBlock = SOURCE.match(/const zh = \{([\s\S]*?)\};/)?.[1] ?? ''
  const enBlock = SOURCE.match(/const en = \{([\s\S]*?)\};/)?.[1] ?? ''
  const keysOf = (block) => [...block.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]).sort()
  const zhKeys = keysOf(zhBlock)
  const enKeys = keysOf(enBlock)
  assert.ok(zhKeys.length > 20, `zh dictionary too small: ${zhKeys.length}`)
  assert.deepEqual(enKeys, zhKeys)
})

test('panel rpc namespace matches the host half', async () => {
  const host = await readFile(fileURLToPath(new URL('../src/panel-rpc.ts', import.meta.url)), 'utf8')
  const nsClient = SOURCE.match(/const RPC_NAMESPACE = '([^']+)'/)?.[1]
  const nsHost = host.match(/export const PANEL_API_PREFIX = '([^']+)'/)?.[1]
  assert.equal(nsClient, nsHost.replace('/api/', ''))
})

test('client artifact ships the three chart components and the cache-hit tiers', () => {
  assert.match(SOURCE, /function TrendChart\(/)
  assert.match(SOURCE, /function ModelDonut\(/)
  assert.match(SOURCE, /function cacheHitBar\(/)
  // SVG chart geometry is hand-rolled (no chart library): arc + polyline helpers.
  assert.match(SOURCE, /function arcPath\(/)
  assert.match(SOURCE, /function linePath\(/)
  // Cache-hit tier classes: green >=80, yellow 50-79, orange-red <50, none.
  for (const tier of ['lss-hit-high', 'lss-hit-mid', 'lss-hit-low', 'lss-hit-none']) {
    assert.ok(SOURCE.includes(tier), `cache tier ${tier} missing`)
  }
  // Trend chart series colors are panel-owned literal hexes (0.10.5).
  assert.match(SOURCE, /lss-line-in\{stroke:#4D6BFE\}/)
  assert.match(SOURCE, /lss-line-out\{stroke:#16A34A\}/)
})

test('client artifact offers cache-column sort and keeps the old div bars out', () => {
  assert.match(SOURCE, /setSortByCache/)
  assert.match(SOURCE, /sortedModels/)
  assert.doesNotMatch(SOURCE, /lss-bars/)  // 0.10.0 div bar chart removed
  assert.match(SOURCE, /lss-th-sortable/)
})

test('client artifact pins chart ink to a panel-owned literal palette: no host token, no color-mix in ink rules', () => {
  // 0.10.5: one desktop shell ships a near-black light-branch brand token,
  // which rendered every var()-driven chart color black. Chart ink is now a
  // literal panel palette; text/border/background chrome still reads tokens.
  const literalColors = SOURCE.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
  assert.ok(literalColors.length >= 16, 'literal palette hexes missing')
  for (const hex of ['#4D6BFE', '#16A34A', '#F59E0B', '#EF4444', '#8B5CF6', '#0EA5E9', '#EC4899', '#14B8A6']) {
    assert.ok(SOURCE.includes(hex), `light palette hex ${hex} missing`)
  }
  for (const hex of ['#7C93FF', '#34D399', '#FBBF24', '#F87171', '#A78BFA', '#38BDF8', '#F472B6', '#2DD4BF']) {
    assert.ok(SOURCE.includes(hex), `dark palette hex ${hex} missing`)
  }
  // Every ink rule (line/dot/donut/legend/area/hit) must be token-free.
  const inkRules = SOURCE.match(/^[^\n]*\.(lss-line-in|lss-line-out|lss-dot-in|lss-dot-out|lss-dot-legend-[a-z]+|lss-pal-[0-7]|lss-area-stop-[a-z]+|lss-hit-(high|mid|low))[^\n]*\{[^\n]*$/gm) ?? []
  assert.ok(inkRules.length >= 20, `ink rules under-collected: ${inkRules.length}`)
  for (const rule of inkRules) {
    assert.doesNotMatch(rule, /var\(--dsw/, `ink rule still reads a host token: ${rule}`)
    assert.doesNotMatch(rule, /color-mix/, `ink rule still uses color-mix: ${rule}`)
  }
})

test('client artifact routes SVG colors through CSS classes, never presentation attributes', () => {
  // Chromium does not resolve var()/color-mix() in SVG presentation attributes;
  // stopColor here regressed the trend area gradient to solid black.
  assert.doesNotMatch(SOURCE, /stopColor/)
  assert.match(SOURCE, /lss-area-stop-top/)
  assert.match(SOURCE, /lss-area-stop-bottom/)
  // Palette colors live in `.lss-pal-0..7` classes pinning `--lss-pal`.
  assert.doesNotMatch(SOURCE, /paletteColor/)
  assert.match(SOURCE, /lss-pal-0/)
  assert.match(SOURCE, /--lss-pal/)
  assert.match(SOURCE, /\.lss-slice\{fill:var\(--lss-pal\)\}/)
  assert.match(SOURCE, /\.lss-swatch\{background:var\(--lss-pal\)\}/)
})

test('client artifact carries the dark brightening layer on the host dark-theme attribute', () => {
  // Host toggles `data-ds-dark-theme` on <body> (client-ui-theme boot-theme.ts);
  // surfaces mix host tokens, but dark chart ink overrides are literal brightened hexes.
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-card\{/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-panel\{/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-pal-0\{--lss-pal:#7C93FF\}/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-line-in\{stroke:#7C93FF\}/)
  // Cache-hit mid tier reads a literal amber in both themes (0.10.5 palette).
  assert.match(SOURCE, /lss-hit-mid \.lss-hit-fill\{background:#F59E0B\}/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-hit-mid \.lss-hit-fill\{background:#FBBF24\}/)
})

test('client artifact hover surfaces exist for trend tooltip and donut highlight', () => {
  assert.match(SOURCE, /lss-tooltip/)
  assert.match(SOURCE, /lss-crosshair/)
  assert.match(SOURCE, /lss-slice-dim/)
})

test('package.json dsh.client.inject includes plugin-manager and settings without hard-injecting configForms', async () => {
  const pkg = JSON.parse(await readFile(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-plugin-manager'))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings'))
  assert.match(SOURCE, /const inject = \['slots', 'connection', 'locale'\]/)
})

/** Minimal React + hooks harness to execute src/client.js components directly. */
function createReactHarness() {
  const slots = []
  let stateValues = []
  let stateIndex = 0
  let effects = []
  const h = (type, props, ...children) => ({
    type,
    props: props ?? {},
    children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false),
  })
  const React = {
    createElement: h,
    useState(init) {
      const idx = stateIndex++
      if (!(idx in stateValues)) stateValues[idx] = typeof init === 'function' ? init() : init
      const setState = (next) => {
        stateValues[idx] = typeof next === 'function' ? next(stateValues[idx]) : next
      }
      return [stateValues[idx], setState]
    },
    useEffect(fn) {
      effects.push(fn)
    },
    useMemo(fn) {
      return fn()
    },
    useCallback(fn) {
      return fn
    },
    useRef(init) {
      const idx = stateIndex++
      if (!(idx in stateValues)) stateValues[idx] = { current: init }
      return stateValues[idx]
    },
  }
  const render = (Component, props) => {
    stateIndex = 0
    effects = []
    const tree = Component(props)
    for (const eff of effects) eff()
    return tree
  }
  const findAll = (node, pred, out = []) => {
    if (!node || typeof node !== 'object') return out
    if (pred(node)) out.push(node)
    for (const child of node.children ?? []) findAll(child, pred, out)
    return out
  }
  const textOf = (node) => {
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (!node || typeof node !== 'object') return ''
    return (node.children ?? []).map(textOf).join('')
  }
  return { React, render, findAll, textOf, slots }
}

async function loadClientModule(React) {
  const vm = await import('node:vm')
  let loaded
  const sandbox = {
    globalThis: {
      __ModuleLoader__: {
        load(spec) { loaded = spec },
      },
    },
    console,
    Date,
    Math,
    Number,
    String,
    Object,
    Array,
    Set,
    Error,
    Promise,
  }
  vm.runInNewContext(SOURCE, sandbox, { filename: 'client.js' })
  return loaded.factory((id) => {
    if (id === 'react') return React
    throw new Error(`unexpected require: ${id}`)
  })
}

function createFakeCtx(initialServices = {}) {
  const services = { ...initialServices }
  const slotRegs = []
  const injectCallbacks = []
  const effects = []
  const cleanups = []
  const ctx = {
    connection: { rpc: { call: async () => ({ ok: true, value: { steps: 0 } }) } },
    locale: {
      register: () => () => {},
      bind: () => undefined,
    },
    get: (name) => services[name],
    inject(deps, cb) {
      injectCallbacks.push({ deps, cb })
      if (deps.every((d) => services[d] !== undefined)) {
        const subCtx = Object.fromEntries(deps.map((d) => [d, services[d]]))
        const off = cb(subCtx)
        if (typeof off === 'function') cleanups.push(off)
      }
    },
    effect(fn) {
      const off = fn()
      effects.push(off)
      if (typeof off === 'function') cleanups.push(off)
      return off
    },
    slots: {
      inject(_name, factory) {
        return factory()
      },
      register(meta, component) {
        const entry = { meta, component, active: true }
        slotRegs.push(entry)
        return () => { entry.active = false }
      },
    },
  }
  const provideService = (name, value) => {
    services[name] = value
    for (const item of injectCallbacks) {
      if (item.deps.includes(name) && item.deps.every((d) => services[d] !== undefined)) {
        const subCtx = Object.fromEntries(item.deps.map((d) => [d, services[d]]))
        const off = item.cb(subCtx)
        if (typeof off === 'function') cleanups.push(off)
      }
    }
  }
  return { ctx, slotRegs, provideService, cleanups }
}

function createFakeForm(initialValue, initialRevision = 1, opts = {}) {
  let state = {
    status: opts.status ?? 'ready',
    value: { ...initialValue },
    revision: initialRevision,
  }
  const listeners = new Set()
  const calls = []
  let conflictOnce = opts.conflictOnce === true
  const notify = () => { for (const fn of listeners) fn() }
  return {
    get state() { return state },
    calls,
    getSnapshot: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    setSnapshot(next) { state = next; notify() },
    async mutate(ops, revision) {
      calls.push({ ops, revision })
      if (conflictOnce) {
        conflictOnce = false
        state = { ...state, revision: state.revision + 1 }
        notify()
        return false
      }
      const nextValue = { ...state.value }
      for (const op of ops) {
        if (op.op === 'set' && Array.isArray(op.path) && op.path.length === 1) {
          nextValue[op.path[0]] = op.value
        }
      }
      state = { status: 'ready', value: nextValue, revision: state.revision + 1 }
      notify()
      return true
    },
  }
}

test('plugins.bundle.config registers with package key and LlmStatsSettingsPanel degrades cleanly when props.form is undefined', async () => {
  const rh = createReactHarness()
  const mod = await loadClientModule(rh.React)
  const { ctx, slotRegs } = createFakeCtx()
  mod.apply(ctx)

  const settingsReg = slotRegs.find((r) => r.meta.name === 'plugins.bundle.config')
  assert.ok(settingsReg, 'plugins.bundle.config must be registered')
  assert.equal(settingsReg.meta.key, '@aiwayds/dsh-llm-stats')
  assert.equal(settingsReg.meta.locale, 'llmStatsPanel')

  // Render directly with props.form === undefined (no throw, disabled controls).
  const tree = rh.render(settingsReg.component, { form: undefined, ctx })
  const text = rh.textOf(tree)
  assert.match(text, /配置表单服务/)
  const switches = rh.findAll(tree, (n) => n.type === 'button' && n.props.role === 'switch')
  assert.equal(switches.length, 2)
  assert.equal(switches[0].props.disabled, true)
  assert.equal(switches[1].props.disabled, true)
})

test('LlmStatsSettingsPanel mutates showInSidebar, mode, retentionDays with conflict retry and opens panel', async () => {
  const rh = createReactHarness()
  const mod = await loadClientModule(rh.React)
  const selected = []
  const layout = { selectPanel: (id) => selected.push(id) }
  const form = createFakeForm({ showInSidebar: true, mode: 'on', retentionDays: 365 }, 1, { conflictOnce: true })
  const { ctx, slotRegs } = createFakeCtx({
    layout,
    configForms: { get: (id) => (id === 'dsh-llm-stats' ? form : undefined) },
  })
  mod.apply(ctx)

  const settingsReg = slotRegs.find((r) => r.meta.name === 'plugins.bundle.config')
  const injected = settingsReg.meta.inject()

  // Initial render reflects snapshot values.
  let tree = rh.render(settingsReg.component, { ...injected })
  let switches = rh.findAll(tree, (n) => n.type === 'button' && n.props.role === 'switch')
  assert.equal(switches[0].props['aria-checked'], 'true')
  assert.equal(switches[1].props['aria-checked'], 'true')

  // Click showInSidebar switch -> triggers conflict retry (2 calls) and lands at false.
  switches[0].props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(form.calls.length, 2)
  assert.deepEqual(JSON.parse(JSON.stringify(form.calls[0])), { ops: [{ op: 'set', path: ['showInSidebar'], value: false }], revision: 1 })
  assert.deepEqual(JSON.parse(JSON.stringify(form.calls[1])), { ops: [{ op: 'set', path: ['showInSidebar'], value: false }], revision: 2 })
  assert.equal(form.state.value.showInSidebar, false)

  // Re-render and toggle mode -> off.
  tree = rh.render(settingsReg.component, { ...injected })
  switches = rh.findAll(tree, (n) => n.type === 'button' && n.props.role === 'switch')
  assert.equal(switches[0].props['aria-checked'], 'false')
  switches[1].props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(form.state.value.mode, 'off')

  // Invalid retentionDays (< 7) shows validation error without mutating.
  const callsBefore = form.calls.length
  tree = rh.render(settingsReg.component, { ...injected })
  const input = rh.findAll(tree, (n) => n.type === 'input')[0]
  input.props.onChange({ target: { value: '3' } })
  tree = rh.render(settingsReg.component, { ...injected })
  const saveBtn = rh.findAll(tree, (n) => n.type === 'button' && rh.textOf(n) === '保存')[0]
  saveBtn.props.onClick()
  tree = rh.render(settingsReg.component, { ...injected })
  assert.match(rh.textOf(tree), /不小于 7/)
  assert.equal(form.calls.length, callsBefore)

  // Valid retentionDays (90) saves via mutate.
  rh.findAll(tree, (n) => n.type === 'input')[0].props.onChange({ target: { value: '90' } })
  tree = rh.render(settingsReg.component, { ...injected })
  rh.findAll(tree, (n) => n.type === 'button' && rh.textOf(n) === '保存')[0].props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(form.state.value.retentionDays, 90)

  // Open dashboard button calls layout.selectPanel('llm-stats').
  const openBtn = rh.findAll(tree, (n) => n.type === 'button' && rh.textOf(n) === '打开 LLM 用量看板')[0]
  assert.ok(openBtn, 'open dashboard button must render when layout.selectPanel is available')
  openBtn.props.onClick()
  assert.deepEqual(selected, ['llm-stats'])
})

test('sidebar.panellist unmounts and remounts reactively on showInSidebar while main stays registered', async () => {
  const rh = createReactHarness()
  const mod = await loadClientModule(rh.React)
  const { ctx, slotRegs, provideService } = createFakeCtx()
  mod.apply(ctx)

  const activeMain = () => slotRegs.filter((r) => r.meta.name === 'main' && r.active)
  const activeSidebar = () => slotRegs.filter((r) => r.meta.name === 'sidebar.panellist' && r.active)

  // Fail open when configForms is absent.
  assert.equal(activeMain().length, 1)
  assert.equal(activeSidebar().length, 1)

  // Late configForms arrival with showInSidebar: false hides sidebar immediately.
  const form = createFakeForm({ showInSidebar: false, mode: 'on', retentionDays: 365 }, 1)
  provideService('configForms', { get: (id) => (id === 'dsh-llm-stats' ? form : undefined) })
  assert.equal(activeMain().length, 1)
  assert.equal(activeSidebar().length, 0)

  // Loading/error states fail open.
  form.setSnapshot({ status: 'loading', value: { showInSidebar: false }, revision: 2 })
  assert.equal(activeSidebar().length, 1)
  form.setSnapshot({ status: 'error', value: { showInSidebar: false }, revision: 3 })
  assert.equal(activeSidebar().length, 1)

  // Ready false hides again; ready true restores.
  form.setSnapshot({ status: 'ready', value: { showInSidebar: false }, revision: 4 })
  assert.equal(activeSidebar().length, 0)
  assert.equal(activeMain().length, 1)
  form.setSnapshot({ status: 'ready', value: { showInSidebar: true }, revision: 5 })
  assert.equal(activeSidebar().length, 1)
  assert.equal(activeMain().length, 1)
})
