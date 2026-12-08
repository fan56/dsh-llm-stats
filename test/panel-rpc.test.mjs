import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StatsStore } from '../lib/store.js'
import { apply } from '../lib/index.js'
import {
  PANEL_API_PREFIX,
  PANEL_ENDPOINTS,
  buildPanelReport,
  parseClientRequestFallback,
  registerPanelRpc,
} from '../lib/panel-rpc.js'
import { aggregate, foldWeekly, rangeWindow } from '../lib/aggregate.js'

const SID = '22222222-2222-2222-2222-222222222222'
const NOW = new Date('2026-09-01T12:00:00').getTime()

/** One billed step record appended straight into a private store. */
function record(over = {}) {
  return {
    v: 1,
    sid: SID,
    turn: 1,
    step: 1,
    t: NOW - 60_000,
    prov: 'zai',
    model: 'glm-4.6',
    tin: 100,
    cr: 900,
    cw: 50,
    out: 20,
    llmMs: 1_500,
    ttftMs: 350,
    decMs: 1_000,
    decTk: 20,
    tools: 1,
    toolMs: 200,
    ...over,
  }
}

/** Wire the plugin against a stub context, then grab the panel routes. */
function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-llm-stats-panel-'))
  const now = () => NOW
  const store = new StatsStore(dir, { now })
  const routes = []
  const injected = []
  const ctx = {
    on() {
      return () => {}
    },
    commands: { register() {} },
    effect() {},
    inject(names, fn) {
      injected.push(names)
      const cctx = {
        connection: {
          fetch: {
            register(route) {
              routes.push(route)
            },
          },
        },
      }
      fn(cctx)
    },
  }
  apply(ctx, {}, { now, createStore: () => store })
  return { dir, store, routes, injected, now, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

/** POST a client-request envelope through a captured route. */
async function callRoute(route, body, headers = { 'content-type': 'application/json' }) {
  return route.fetch({
    headers: new Headers(headers),
    json: body,
    signal: { throwIfAborted() {} },
    async json() {
      return body
    },
  })
}

async function serverPayloadOf(response) {
  assert.equal(response.status, 200)
  const payload = await response.json()
  assert.equal(payload.type, 'server-response')
  return payload.result
}

test('apply wires the panel routes through the connection inject scope', () => {
  const h = harness()
  try {
    assert.deepEqual(h.injected, [['connection']])
    assert.equal(h.routes.length, PANEL_ENDPOINTS.length)
    for (const route of h.routes) {
      assert.match(route.path, /^\/api\/llm-stats\//)
      assert.deepEqual(route.methods, ['POST'])
    }
  } finally {
    h.cleanup()
  }
})

test('registerPanelRpc silently skips a context without connection.fetch.register', () => {
  let calls = 0
  registerPanelRpc({ connection: undefined }, { store: undefined, now: () => NOW })
  registerPanelRpc({ connection: { fetch: undefined } }, { store: undefined, now: () => NOW })
  registerPanelRpc({}, { store: { readAll: () => [], }, now: () => NOW })
  assert.equal(calls, 0)
})

test('report returns numeric aggregates matching the upstream aggregate output', async () => {
  const h = harness()
  try {
    h.store.append(record())
    h.store.append(record({ turn: 1, step: 2, model: 'deepseek-v4', tin: 10, cr: 0, cw: 0, out: 5, tools: 0, toolMs: 0 }))
    const route = h.routes.find(r => r.path === `${PANEL_API_PREFIX}/report`)
    const method = route.path.slice('/api/'.length)
    const envelope = { type: 'client-request', rpcId: 'rpc-1', method, payload: { range: 'day' } }
    const result = await serverPayloadOf(await callRoute(route, envelope))
    assert.equal(result.ok, true)
    const report = result.value
    assert.equal(report.range, 'day')
    assert.equal(report.label, 'today')
    assert.deepEqual(report.window, rangeWindow('day', NOW))
    // Two records: tin 110, cr 900, cw 50, out 25 → billedIn 1060, total 1085.
    assert.equal(report.totals.steps, 2)
    assert.equal(report.totals.requests, 2)
    assert.equal(report.totals.tin, 110)
    assert.equal(report.totals.cr, 900)
    assert.equal(report.totals.cw, 50)
    assert.equal(report.totals.out, 25)
    assert.equal(report.totals.billedIn, 1060)
    assert.equal(report.totals.total, 1085)
    // Cache hit = 900 / 1060 → 85%.
    assert.equal(report.totals.cacheHit, 85)
    assert.equal(report.totals.ttftSamples, 2)
    assert.equal(report.totals.ttftMs, 350)
    // tokPerSec = (20+20 out) over (1000+1000 ms decode) → 20.
    assert.equal(Math.round(report.totals.tokPerSec * 100) / 100, 20)
    // Cross-check against the same aggregate computed upstream.
    const agg = aggregate(h.store.readAll(), rangeWindow('day', NOW))
    assert.equal(report.totals.steps, agg.totals.steps)
    assert.equal(report.perModel.length, 2)
    assert.equal(report.perModel[0].model, 'glm-4.6') // 120 billed > 15 billed
    assert.equal(report.perModel[1].model, 'deepseek-v4')
    const glm = report.perModel.find(m => m.model === 'glm-4.6')
    assert.equal(glm.billedIn, 1050)
    assert.equal(glm.cacheHit, Math.round(900 / 1050 * 100))
    // 0.10.4: per-model steps serialize (the panel's By-model table renders
    // them; missing field rendered "undefined" in 0.10.0-0.10.3).
    assert.equal(glm.steps, 1)
    assert.equal(report.perModel.find(m => m.model === 'deepseek-v4').steps, 1)
    assert.equal(report.perModel.reduce((sum, m) => sum + m.steps, 0), report.totals.steps)
    assert.equal(report.perDay.length, 1)
    // Legacy tokens measure (tin+out) unchanged from 0.10.0.
    assert.equal(report.perDay[0].tokens, 110 + 25)
    // 0.10.1: bucket in/out split mirrors the upstream BarRow exactly.
    assert.equal(report.perDay[0].in, agg.byDay[0].in)
    assert.equal(report.perDay[0].out, agg.byDay[0].out)
    assert.equal(report.perDay[0].in, 110 + 900 + 50) // billedIn measure
    assert.equal(report.perDay[0].out, 25)
  } finally {
    h.cleanup()
  }
})

test('weekly fold applies to long ranges and daily bars stay for short ones', async () => {
  const h = harness()
  try {
    h.store.append(record())
    const fetchReport = async (range) => {
      const route = h.routes.find(r => r.path === `${PANEL_API_PREFIX}/report`)
      const envelope = { type: 'client-request', rpcId: 'r', method: route.path.slice('/api/'.length), payload: { range } }
      return (await serverPayloadOf(await callRoute(route, envelope))).value
    }
    const week = await fetchReport('week')
    assert.equal(week.perDay[0].end - week.perDay[0].t, 86_400_000)
    const year = await fetchReport('12m')
    assert.equal(year.perDay[0].end - year.perDay[0].t, 7 * 86_400_000)
    // 0.10.1: the weekly fold carries the in/out split through.
    assert.equal(typeof year.perDay[0].in, 'number')
    assert.equal(typeof year.perDay[0].out, 'number')
    const yearAgg = aggregate(h.store.readAll(), rangeWindow('12m', NOW))
    const yearFolded = foldWeekly(yearAgg.byDay)
    assert.equal(year.perDay[0].in, yearFolded[0].in)
    assert.equal(year.perDay[0].out, yearFolded[0].out)
  } finally {
    h.cleanup()
  }
})

test('ledger returns whole-ledger coverage facts', async () => {
  const h = harness()
  try {
    h.store.append(record())
    const route = h.routes.find(r => r.path === `${PANEL_API_PREFIX}/ledger`)
    const envelope = { type: 'client-request', rpcId: 'r', method: route.path.slice('/api/'.length), payload: {} }
    const result = await serverPayloadOf(await callRoute(route, envelope))
    assert.equal(result.ok, true)
    assert.equal(result.value.steps, 1)
    assert.equal(result.value.earliest, record().t)
  } finally {
    h.cleanup()
  }
})

test('envelope validation: 415 non-json, 400 bad json, 400 bad envelope, unknown range', async () => {
  const h = harness()
  try {
    const route = h.routes.find(r => r.path === `${PANEL_API_PREFIX}/report`)
    const notJson = await callRoute(route, 'x', { 'content-type': 'text/plain' })
    assert.equal(notJson.status, 415)
    assert.deepEqual(await notJson.json(), { error: 'unsupported_media_type' })

    const rawBad = { headers: new Headers({ 'content-type': 'application/json' }), signal: { throwIfAborted() {} }, json: async () => { throw new Error('nope') } }
    const badJson = await route.fetch(rawBad)
    assert.equal(badJson.status, 400)
    assert.deepEqual(await badJson.json(), { error: 'invalid_json' })

    const badEnvelope = await callRoute(route, { type: 'other', rpcId: 'r', method: 'llm-stats/report', payload: {} })
    assert.equal(badEnvelope.status, 400)
    assert.deepEqual(await badEnvelope.json(), { error: 'invalid_rpc_envelope' })

    const wrongMethod = await callRoute(route, { type: 'client-request', rpcId: 'r', method: 'other/route', payload: {} })
    assert.equal(wrongMethod.status, 400)

    const unknownRange = await callRoute(route, { type: 'client-request', rpcId: 'r', method: 'llm-stats/report', payload: { range: 'fortnight' } })
    const payload = await serverPayloadOf(unknownRange)
    assert.equal(payload.ok, false)
    assert.equal(payload.error.code, 'invalid_input')
    assert.match(payload.error.message, /fortnight/)

    const extraKeys = await callRoute(route, { type: 'client-request', rpcId: 'r', method: 'llm-stats/report', payload: { range: 'day', extra: 1 } })
    const p2 = await serverPayloadOf(extraKeys)
    assert.equal(p2.ok, false)
    assert.equal(p2.error.code, 'invalid_input')
  } finally {
    h.cleanup()
  }
})

test('parseClientRequestFallback mirrors the schema contract', () => {
  const method = 'llm-stats/report'
  const good = { type: 'client-request', rpcId: 'rpc-9', method, payload: { range: 'week' } }
  assert.deepEqual(parseClientRequestFallback(good, method), { success: true, data: good })
  assert.equal(parseClientRequestFallback({ ...good, rpcId: '  ' }, method).success, false)
  assert.equal(parseClientRequestFallback({ ...good, method: 'other' }, method).success, false)
  assert.equal(parseClientRequestFallback({ type: 'client-request' }, method).success, false)
  assert.equal(parseClientRequestFallback('string', method).success, false)
})

test('buildPanelReport precomputes derived numbers', () => {
  const records = [record()]
  const agg = aggregate(records, rangeWindow('week', NOW))
  const report = buildPanelReport('week', agg)
  assert.equal(report.totals.cacheHit, Math.round(900 / 1050 * 100))
  assert.equal(report.totals.tokPerSec, 20)
  assert.equal(report.perModel[0].cacheHit, report.totals.cacheHit)
  assert.equal(report.label, 'last 7 days')
})
