/**
 * Optional Tier-A declarative UI integration for `ctx.uiSurface` (ADR-0015).
 *
 * Zero runtime dependencies: uses structural typing only so headless, web,
 * Feishu, and `dsh-tui-pi` hosts remain completely unaffected. When
 * `ctx.uiSurface` is absent, `mountUiSurface()` returns a safe no-op handle.
 *
 * @module @aiwayds/dsh-llm-stats/ui-surface
 */

import { aggregate, rangeWindow } from './aggregate.ts'
import { cacheHitPercent, formatDuration, formatTokens } from './render.ts'
import type { StatsStore } from './store.ts'
import { RANGES, type RangeKey, type StepRecord } from './types.ts'

export type UiTone = 'base' | 'muted' | 'accent' | 'success' | 'warning' | 'danger' | 'code'

export interface UiDisposable {
  dispose(): void
}

export interface UiActionSpec {
  readonly id: string
  readonly label: string
  readonly tone?: 'primary' | 'ghost' | 'danger'
}

export interface UiStatusSpec {
  readonly id: string
  readonly text: string
  readonly tone?: UiTone
  readonly priority?: number
  readonly align?: 'left' | 'right'
}

export type UiBlockSpec =
  | { readonly type: 'text'; readonly text: string; readonly tone?: UiTone; readonly bold?: boolean }
  | { readonly type: 'badges'; readonly items: readonly { readonly label: string; readonly tone?: UiTone }[] }
  | { readonly type: 'kv'; readonly rows: readonly { readonly key: string; readonly value: string; readonly tone?: UiTone }[] }
  | { readonly type: 'progress'; readonly label?: string; readonly done: number; readonly total: number; readonly detail?: string }
  | { readonly type: 'table'; readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[] }
  | { readonly type: 'tabs'; readonly activeId?: string; readonly tabs: readonly { readonly id: string; readonly title: string; readonly body: readonly UiBlockSpec[] }[] }

export interface UiPanelRegistration {
  readonly id: string
  readonly title: string
  readonly size?: 'medium' | 'large' | 'xlarge' | 'full'
  readonly blocks?: readonly UiBlockSpec[]
  readonly actions?: readonly UiActionSpec[]
  onAction?(actionId: string, payload?: unknown, sessionId?: string): unknown | Promise<unknown>
}

export interface UiSurfaceLike {
  forPlugin?(pluginId: string): UiSurfaceLike
  registerStatus(def: UiStatusSpec): UiDisposable
  registerPanel(def: UiPanelRegistration): UiDisposable
  openPanel(panelId: string, params?: Record<string, unknown>): void
  updatePanel(panelId: string, patch: { title?: string; blocks?: readonly UiBlockSpec[]; actions?: readonly UiActionSpec[] }): void
  toast(message: string, tone?: UiTone): void
}

export interface MountedUiSurface {
  readonly active: boolean
  refresh(): void
  openPanel(): void
  dispose(): void
}

const MAX_MODEL_ROWS = 8
const PANEL_ID = 'overview'
const STATUS_ID = 'today'
const PANEL_RANGES: readonly { key: RangeKey; title: string }[] = [
  { key: 'day', title: 'Today' },
  { key: 'week', title: '7 Days' },
  { key: 'month', title: '30 Days' },
]

function cacheTone(pct: number | null): UiTone {
  if (pct === null) return 'muted'
  if (pct >= 50) return 'success'
  if (pct > 0) return 'warning'
  return 'muted'
}

/** Probe for an optional `ctx.uiSurface` service without declaring a hard inject. */
export function resolveUiSurface(ctx: unknown): UiSurfaceLike | undefined {
  if (ctx === null || typeof ctx !== 'object') return undefined
  const host = ctx as { get?(name: string): unknown; uiSurface?: unknown }
  let candidate: unknown
  try {
    candidate = host.get?.('uiSurface')
  } catch {
    candidate = undefined
  }
  if (candidate === undefined) {
    try {
      candidate = host.uiSurface
    } catch {
      candidate = undefined
    }
  }
  if (candidate === null || typeof candidate !== 'object') return undefined
  const svc = candidate as Partial<UiSurfaceLike>
  if (
    typeof svc.registerStatus !== 'function' ||
    typeof svc.registerPanel !== 'function' ||
    typeof svc.openPanel !== 'function' ||
    typeof svc.updatePanel !== 'function'
  ) {
    return undefined
  }
  if (typeof svc.forPlugin === 'function') {
    const scoped = svc.forPlugin('@aiwayds/dsh-llm-stats')
    if (scoped && typeof scoped === 'object') return scoped
  }
  return svc as UiSurfaceLike
}

/** Build declarative `UiBlock` content for one rolling window tab. */
export function buildStatsTabBlocks(
  rangeKey: RangeKey,
  records: readonly StepRecord[],
  nowMs: number,
): UiBlockSpec[] {
  const agg = aggregate(records, rangeWindow(rangeKey, nowMs))
  const t = agg.totals
  const billedInput = t.tin + t.cr + t.cw
  const hitPct = cacheHitPercent(t)
  const hitLabel = hitPct === null ? 'CH -' : `CH ${hitPct}%`

  const blocks: UiBlockSpec[] = [
    {
      type: 'badges',
      items: [
        { label: RANGES[rangeKey].label, tone: 'accent' },
        { label: hitLabel, tone: cacheTone(hitPct) },
      ],
    },
    {
      type: 'kv',
      rows: [
        { key: 'Sessions', value: String(t.sessions) },
        { key: 'Requests / Steps', value: `${t.requests} / ${t.steps}` },
        { key: 'Tokens (in / out)', value: `${formatTokens(t.tin)} / ${formatTokens(t.out)}`, tone: 'code' },
        { key: 'Cache Read', value: formatTokens(t.cr) },
        { key: 'Model Time', value: formatDuration(t.llmMs) },
        { key: 'Tool Time', value: formatDuration(t.toolMs) },
      ],
    },
    {
      type: 'progress',
      label: 'Cache',
      done: t.cr,
      total: billedInput,
      detail: hitPct === null ? 'n/a' : `${hitPct}%`,
    },
  ]

  const billedModels = agg.byModel.filter(row => row.requests > 0).slice(0, MAX_MODEL_ROWS)
  if (billedModels.length > 0) {
    blocks.push({
      type: 'table',
      columns: ['Model', 'Reqs', 'In', 'Out', 'Cache', 'LLM'],
      rows: billedModels.map(row => {
        const modelHit = cacheHitPercent(row)
        return [
          row.model,
          String(row.requests),
          formatTokens(row.tin),
          formatTokens(row.out),
          modelHit === null ? '-' : `${modelHit}%`,
          formatDuration(row.llmMs),
        ]
      }),
    })
  } else {
    blocks.push({ type: 'text', text: 'No LLM activity in this window.', tone: 'muted' })
  }

  return blocks
}

/** Build the 3-tab declarative overview panel blocks (`Today`, `7 Days`, `30 Days`). */
export function buildStatsPanelBlocks(
  records: readonly StepRecord[],
  nowMs: number,
): UiBlockSpec[] {
  return [
    {
      type: 'tabs',
      activeId: 'day',
      tabs: PANEL_RANGES.map(({ key, title }) => ({
        id: key,
        title,
        body: buildStatsTabBlocks(key, records, nowMs),
      })),
    },
  ]
}

/** Build the compact right-aligned status pill for today's usage. */
export function buildStatsStatusSpec(
  records: readonly StepRecord[],
  nowMs: number,
): UiStatusSpec {
  const t = aggregate(records, rangeWindow('day', nowMs)).totals
  const hitPct = cacheHitPercent(t)
  const totalTokens = t.tin + t.out
  const text = hitPct === null
    ? `${formatTokens(totalTokens)} tok`
    : `${formatTokens(totalTokens)} tok · CH ${hitPct}%`
  return {
    id: STATUS_ID,
    text,
    tone: cacheTone(hitPct),
    priority: 5,
    align: 'right',
  }
}

const NOOP_SURFACE: MountedUiSurface = Object.freeze({
  active: false,
  refresh() {},
  openPanel() {},
  dispose() {},
})

/**
 * Mount the status pill and tabbed overview panel when `ctx.uiSurface` exists.
 * Always fails open: any host UI error is swallowed so recording never breaks.
 */
export function mountUiSurface(options: {
  ctx: unknown
  store: StatsStore
  now: () => number
}): MountedUiSurface {
  const surface = resolveUiSurface(options.ctx)
  if (!surface) return NOOP_SURFACE

  let statusHandle: UiDisposable | undefined
  let panelHandle: UiDisposable | undefined
  let disposed = false

  const readRecords = (): readonly StepRecord[] => {
    try {
      return options.store.readAll()
    } catch {
      return []
    }
  }

  const refresh = (): void => {
    if (disposed) return
    try {
      const nowMs = options.now()
      const records = readRecords()
      statusHandle?.dispose()
      statusHandle = surface.registerStatus(buildStatsStatusSpec(records, nowMs))
      surface.updatePanel(PANEL_ID, {
        blocks: buildStatsPanelBlocks(records, nowMs),
      })
    } catch {
      // UI refresh must never interfere with step recording.
    }
  }

  try {
    const nowMs = options.now()
    const records = readRecords()
    statusHandle = surface.registerStatus(buildStatsStatusSpec(records, nowMs))
    panelHandle = surface.registerPanel({
      id: PANEL_ID,
      title: 'LLM Usage Stats',
      size: 'large',
      blocks: buildStatsPanelBlocks(records, nowMs),
      actions: [{ id: 'refresh', label: 'Refresh', tone: 'primary' }],
      onAction(actionId) {
        if (actionId === 'refresh') {
          refresh()
          return { refreshed: true }
        }
        return { ignored: actionId }
      },
    })
  } catch {
    statusHandle?.dispose()
    panelHandle?.dispose()
    return NOOP_SURFACE
  }

  return {
    active: true,
    refresh,
    openPanel() {
      if (disposed) return
      refresh()
      try {
        surface.openPanel(PANEL_ID)
      } catch {
        // Ignore host open errors.
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      statusHandle?.dispose()
      panelHandle?.dispose()
    },
  }
}
