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

test('client artifact covers the six shipped ranges and reads theme tokens only', () => {
  for (const key of ['day', 'week', 'month', '3m', '6m', '12m']) {
    assert.ok(SOURCE.includes(`'${key}'`), `range ${key} missing`)
  }
  // No literal colors outside the token grammar (artwork exception not used here).
  const colorLiterals = SOURCE.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
  assert.equal(colorLiterals.length, 0, `found literal colors: ${colorLiterals.join(', ')}`)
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
  // Trend chart series colors read theme aliases directly.
  assert.match(SOURCE, /lss-line-in\{stroke:var\(--dsw-alias-brand-primary\)\}/)
  assert.match(SOURCE, /lss-line-out\{stroke:var\(--dsw-alias-state-success-primary\)\}/)
})

test('client artifact offers cache-column sort and keeps the old div bars out', () => {
  assert.match(SOURCE, /setSortByCache/)
  assert.match(SOURCE, /sortedModels/)
  assert.doesNotMatch(SOURCE, /lss-bars/)  // 0.10.0 div bar chart removed
  assert.match(SOURCE, /lss-th-sortable/)
})

test('client artifact derives every color from alias tokens: zero literal hex, zero raw color-mix sources', () => {
  const colorLiterals = SOURCE.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
  assert.equal(colorLiterals.length, 0, `found literal colors: ${colorLiterals.join(', ')}`)
  // categorical palette + gradients + cache tiers all come from the four state/brand aliases
  // (`state-warn-primary` is the real host token; 0.10.1 asserted `state-warning-primary`,
  // which does not exist in the host CSS and resolved to black)
  for (const token of ['brand-primary', 'state-success-primary', 'state-warn-primary', 'state-error-primary']) {
    assert.ok(SOURCE.includes(`--dsw-alias-${token}`), `palette alias ${token} missing`)
  }
  assert.match(SOURCE, /color-mix\(in srgb/)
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
  // every dark override must hang off that selector and stay token-derived.
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-card\{/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-panel\{/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-pal-0\{--lss-pal:var\(--dsw-static-deepseek-450\)\}/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-line-in\{stroke:var\(--dsw-static-deepseek-450\)\}/)
  // Cache-hit mid tier reads the real warn alias (light) and amber token (dark).
  assert.match(SOURCE, /lss-hit-mid \.lss-hit-fill\{background:var\(--dsw-alias-state-warn-primary\)\}/)
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.lss-hit-mid \.lss-hit-fill\{background:var\(--dsw-static-amber-400\)\}/)
})

test('client artifact hover surfaces exist for trend tooltip and donut highlight', () => {
  assert.match(SOURCE, /lss-tooltip/)
  assert.match(SOURCE, /lss-crosshair/)
  assert.match(SOURCE, /lss-slice-dim/)
})
