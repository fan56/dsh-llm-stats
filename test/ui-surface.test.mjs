import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StatsStore } from '../lib/store.js'
import { apply } from '../lib/index.js'
import { resolveUiSurface } from '../lib/ui-surface.js'

const NOW = new Date('2026-09-01T12:00:00').getTime()
let seq = 0

function ev(type, time, data) {
  seq += 1
  return { type, seq, time, data }
}

function makeStubSurface() {
  const statuses = new Map()
  const panels = new Map()
  const opened = []
  let disposed = 0
  const surface = {
    registerStatus(def) {
      statuses.set(def.id, def)
      return {
        dispose() {
          statuses.delete(def.id)
          disposed += 1
        },
      }
    },
    registerPanel(def) {
      panels.set(def.id, def)
      return {
        dispose() {
          panels.delete(def.id)
          disposed += 1
        },
      }
    },
    openPanel(panelId) {
      opened.push(panelId)
    },
    updatePanel(panelId, patch) {
      const prev = panels.get(panelId)
      if (!prev) return
      panels.set(panelId, { ...prev, ...patch })
    },
    toast() {},
  }
  return { surface, statuses, panels, opened, getDisposed: () => disposed }
}

test('without ctx.uiSurface, /llm-stats ui degrades gracefully to markdown day report', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-llm-stats-noui-'))
  const commands = []
  const effects = []
  const ctx = {
    on() {
      return () => {}
    },
    commands: {
      register(def) {
        commands.push(def)
        return () => {}
      },
    },
    effect(fn) {
      effects.push(fn)
    },
  }
  try {
    apply(ctx, {}, { now: () => NOW, createStore: () => new StatsStore(dir, { now: () => NOW }) })
    effects[0]()
    const res = await commands[0].handler({ rawInput: 'ui', signal: new AbortController().signal })
    assert.equal(res.kind, 'success')
    assert.match(res.text, /today/i)
  } finally {
    effects[1]?.()?.()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with ctx.uiSurface, registers status + 3-tab panel, refreshes on step/end, opens on /llm-stats ui, and disposes cleanly', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-llm-stats-ui-'))
  const stub = makeStubSurface()
  const listeners = {}
  const commands = []
  const effects = []
  const ctx = {
    get(name) {
      return name === 'uiSurface' ? stub.surface : undefined
    },
    on(name, fn) {
      listeners[name] = fn
      return () => delete listeners[name]
    },
    commands: {
      register(def) {
        commands.push(def)
        return () => {}
      },
    },
    effect(fn) {
      effects.push(fn)
    },
  }
  try {
    apply(ctx, {}, { now: () => NOW, createStore: () => new StatsStore(dir, { now: () => NOW }) })
    effects[0]()

    assert.equal(stub.statuses.has('today'), true)
    assert.equal(stub.panels.has('overview'), true)
    const initialPanel = stub.panels.get('overview')
    assert.equal(initialPanel.blocks[0].type, 'tabs')
    assert.deepEqual(
      initialPanel.blocks[0].tabs.map(t => t.title),
      ['Today', '7 Days', '30 Days'],
    )

    const listener = listeners['session/event']
    listener({ id: 's-1' }, ev('request/context', NOW - 600, { provider: 'zai', model: 'glm-4.6' }))
    listener({ id: 's-1' }, ev('step/start', NOW - 500, { turn: 1, step: 1 }))
    listener(
      { id: 's-1' },
      ev('assistant/message', NOW - 100, {
        turn: 1,
        step: 1,
        message: {},
        usage: { inputTokens: 1000, cacheReadTokens: 800, outputTokens: 200 },
      }),
    )
    listener({ id: 's-1' }, ev('step/end', NOW - 50, { turn: 1, step: 1 }))

    const updatedPanel = stub.panels.get('overview')
    const dayTab = updatedPanel.blocks[0].tabs[0]
    const tableBlock = dayTab.body.find(b => b.type === 'table')
    assert.ok(tableBlock, 'expected native table block after billed step')
    assert.equal(tableBlock.rows[0][0], 'glm-4.6')

    const status = stub.statuses.get('today')
    assert.match(status.text, /CH/)

    const openRes = await commands[0].handler({ rawInput: 'ui', signal: new AbortController().signal })
    assert.equal(openRes.kind, 'success')
    assert.deepEqual(stub.opened, ['overview'])

    const actionRes = updatedPanel.onAction('refresh')
    assert.deepEqual(actionRes, { refreshed: true })
  } finally {
    effects[1]?.()?.()
    rmSync(dir, { recursive: true, force: true })
  }
  assert.equal(stub.statuses.size, 0)
  assert.equal(stub.panels.size, 0)
  assert.ok(stub.getDisposed() >= 2)
})

test('resolveUiSurface guards Cordis 4 direct property access and scopes via forPlugin', () => {
  const throwingCtx = {
    get() {
      return undefined
    },
    get uiSurface() {
      throw new Error('cannot get property "uiSurface" without inject')
    },
  }
  assert.equal(resolveUiSurface(throwingCtx), undefined)

  const seen = []
  const base = makeStubSurface().surface
  const scoped = makeStubSurface().surface
  base.forPlugin = (pluginId) => {
    seen.push(pluginId)
    return scoped
  }
  const resolved = resolveUiSurface({
    get(name) {
      return name === 'uiSurface' ? base : undefined
    },
  })
  assert.equal(resolved, scoped)
  assert.deepEqual(seen, ['@aiwayds/dsh-llm-stats'])
})
