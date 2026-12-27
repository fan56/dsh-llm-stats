/**
 * dsh-llm-stats — persistent whole-machine LLM usage ledger with a markdown
 * `/llm-stats` report (GFM tables + emoji).
 *
 * The plugin subscribes to host-level `session/event` streams and folds every
 * closed step into one durable StepRecord line (see dsh-fold), appended to a
 * process-private shard under `$DSH_HOME/llm-stats/` (see dsh-store). All
 * dsh processes on the machine that mount this plugin feed the same ledger;
 * aggregation dedupes on (sid, turn, step), so live recording and a future
 * backfill from session logs can overlap without double counting.
 *
 * `/llm-stats` renders the ledger over rolling calendar-day windows — day,
 * week, month, 3m, 6m, 12m — as a markdown report (GFM tables + emoji) on every surface. Retention
 * (default one year, configurable) is enforced by a locked compaction that
 * merges dead shards into `baseline.jsonl`.
 *
 * @module @aiwayds/dsh-llm-stats
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import { SessionFold, type StepRoute } from './fold.ts'
import { runBackfill } from './backfill.ts'
import { StatsStore, resolveStoreDir } from './store.ts'
import { aggregate, rangeWindow } from './aggregate.ts'
import { renderBackfillSummary, renderHelp, renderReport } from './render.ts'
import { RANGES, resolveRangeKey, type ResolvedConfig } from './types.ts'
import { mountUiSurface } from './ui-surface.ts'
import { registerPanelRpc } from './panel-rpc.ts'

export { SessionFold } from './fold.ts'
export { StatsStore, parseRecords, dedupeRecords, resolveStoreDir, STORE_DIR_NAME } from './store.ts'
export { aggregate, rangeWindow } from './aggregate.ts'
export { renderHelp, renderBackfillSummary, renderReport, formatTokens, formatDuration, cacheHitPercent } from './render.ts'
export { runBackfill, discoverSessionLogs, foldSessionLog, decodeLogLines, scanZstdFrames } from './backfill.ts'
export { buildStatsPanelBlocks, buildStatsStatusSpec, buildStatsTabBlocks, mountUiSurface, resolveUiSurface } from './ui-surface.ts'
export type { MountedUiSurface, UiActionSpec, UiBlockSpec, UiDisposable, UiPanelRegistration, UiStatusSpec, UiSurfaceLike, UiTone } from './ui-surface.ts'
export * from './types.ts'

export const name = 'dsh-llm-stats'
export const inject = ['commands']

/** Plugin configuration (the `Config` schema's resolved shape). */
export interface Config {
  /** `'off'` stops recording; `/llm-stats` and retention cleanup keep working. */
  mode?: 'on' | 'off'
  /** Records older than this many days are dropped at compaction (default 365, min 7). */
  retentionDays?: number
  /** Show the left-sidebar navigation entry (default `true`). */
  showInSidebar?: boolean
}

const DEFAULT_RETENTION_DAYS = 365
const MIN_RETENTION_DAYS = 7
const DEFAULT_SHOW_IN_SIDEBAR = true
/** First compaction after boot; the session-event path must never wait on it. */
const FIRST_COMPACT_DELAY_MS = 60_000
/** Cadence for later rounds. */
const COMPACT_INTERVAL_MS = 24 * 3_600_000

/** Runtime schema for the plugin {@link Config} (loader-facing `Config` export). */
export const Config = z.object({
  mode: z.union([z.const('on'), z.const('off')]).default('on').volatile(),
  retentionDays: z.number().step(1).min(MIN_RETENTION_DAYS).default(DEFAULT_RETENTION_DAYS).volatile(),
  showInSidebar: z.boolean().default(DEFAULT_SHOW_IN_SIDEBAR).volatile(),
}) as unknown as z<Config>

const CONFIG_KEYS: ReadonlySet<string> = new Set(['mode', 'retentionDays', 'showInSidebar'])

/** Unwrap a schemastery volatile ref (`{ get() }` or `{ value }`) or return a plain value as-is. */
function readLive<T>(v: T | { get(): T } | { readonly value: T }): T {
  if (typeof v === 'object' && v !== null) {
    if (typeof (v as { get?: unknown }).get === 'function') return (v as { get(): T }).get()
    if ('value' in v) return (v as { readonly value: T }).value
  }
  return v as T
}

/**
 * Validate, default, and freeze the plugin configuration.
 * @param config - optional plugin configuration; omission selects defaults.
 * @returns an immutable resolved configuration.
 */
export function resolveConfig(config: Config | undefined): ResolvedConfig {
  if (config !== undefined) {
    for (const key of Object.keys(config)) {
      if (!CONFIG_KEYS.has(key)) throw new Error(`dsh-llm-stats: config: unknown key "${key}"`)
    }
  }
  const mode = readLive(config?.mode) ?? 'on'
  if (mode !== 'on' && mode !== 'off') {
    throw new Error('dsh-llm-stats: mode must be "on" or "off"')
  }
  const retentionDays = readLive(config?.retentionDays) ?? DEFAULT_RETENTION_DAYS
  if (!Number.isSafeInteger(retentionDays) || retentionDays < MIN_RETENTION_DAYS) {
    throw new Error(`dsh-llm-stats: retentionDays must be an integer >= ${MIN_RETENTION_DAYS}`)
  }
  const showInSidebar = readLive(config?.showInSidebar) ?? DEFAULT_SHOW_IN_SIDEBAR
  if (typeof showInSidebar !== 'boolean') {
    throw new Error('dsh-llm-stats: showInSidebar must be a boolean')
  }
  return Object.freeze({ mode, retentionDays, showInSidebar })
}

/** Non-serializable seams for deterministic tests. */
export interface Internals {
  /** Wall-clock override (epoch ms). */
  now?: () => number
  /** Store factory override. */
  createStore?: (dir: string) => StatsStore
}

/**
 * Install the ledger recorder and the `/llm-stats` command.
 * @param ctx - plugin context (needs the `commands` service).
 * @param config - plugin configuration; omission selects defaults.
 * @param internals - test seams.
 */
export function apply(ctx: Context, config: Config = {}, internals: Internals = {}): void {
  const policy = resolveConfig(config)
  const liveMode = (): 'on' | 'off' => {
    const v = readLive(config?.mode)
    return v === 'on' || v === 'off' ? v : 'on'
  }
  const liveRetentionDays = (): number => {
    const v = readLive(config?.retentionDays)
    return typeof v === 'number' && Number.isSafeInteger(v) && v >= MIN_RETENTION_DAYS ? v : policy.retentionDays
  }
  const liveShowInSidebar = (): boolean => {
    const v = readLive(config?.showInSidebar)
    return typeof v === 'boolean' ? v : (policy.showInSidebar ?? DEFAULT_SHOW_IN_SIDEBAR)
  }
  const livePolicy = (): ResolvedConfig => ({
    mode: liveMode(),
    retentionDays: liveRetentionDays(),
    showInSidebar: liveShowInSidebar(),
  })
  const now = internals.now ?? Date.now
  const store = internals.createStore?.(resolveStoreDir()) ?? new StatsStore(resolveStoreDir(), { now })
  const fold = new SessionFold()
  const ui = mountUiSurface({ ctx, store, now })

  // Recorder: one committed event in, maybe one record out. Billing must
  // never break a session — fold and append failures are swallowed. The
  // session's own route read seeds attribution across /reload, mid-session
  // mounts, and fold-state eviction (request/context logs only on change).
  // Live `mode` is read per event so toggling recording in settings takes
  // effect immediately without a restart.
  ctx.on('session/event', (session: Session, event: SessionEvent) => {
    if (liveMode() !== 'on') return
    try {
      let route: StepRoute | undefined
      try {
        const rc = session.requestContext()
        if (rc !== undefined) route = { provider: rc.provider, model: rc.model }
      } catch {
        // Event-driven attribution alone still works without the accessor.
      }
      const record = fold.fold(session.id, event, route)
      if (record !== null) {
        store.append(record)
        ui.refresh()
      }
    } catch {
      // Never take the session down over statistics.
    }
  })

  // Retention + dead-shard compaction: off the hot path, silent on failure.
  const compactor = setInterval(() => {
    try {
      store.compact(liveRetentionDays())
    } catch {
      // The next round retries.
    }
  }, COMPACT_INTERVAL_MS)
  const firstCompact = setTimeout(() => {
    try {
      store.compact(liveRetentionDays())
    } catch {
      // The next round retries.
    }
  }, FIRST_COMPACT_DELAY_MS)
  compactor.unref?.()
  firstCompact.unref?.()

  ctx.effect(() => ctx.commands.register({
    name: 'llm-stats',
    description: 'Show LLM usage statistics (tokens, cache hit, time) over a rolling window',
    input: { hint: '[day|week|month|3m|6m|12m|backfill|ui]' },
    handler: async (invocation): Promise<CommandResult> => {
      const raw = invocation.rawInput.trim().toLowerCase()
      if (raw === 'ui' || raw === 'panel') {
        if (ui.active) {
          ui.openPanel()
          return { kind: 'success', text: 'Opened LLM Usage Stats panel.' }
        }
        const report = renderReport('day', aggregate(store.readAll(), rangeWindow('day', now())))
        return { kind: 'success', text: report }
      }
      // Bare invocation shows help (user decision 2026-09-01): usage
      // grammar, active config, and whether the ledger has started.
      if (raw === '') {
        const records = store.readAll()
        const earliest = records.length > 0 ? Math.min(...records.map(r => r.t)) : null
        return { kind: 'success', text: renderHelp(livePolicy(), { steps: records.length, earliest }) }
      }
      if (raw === 'backfill') {
        const outcome = await runBackfill({
          store,
          retentionDays: liveRetentionDays(),
          now,
          signal: invocation.signal,
        })
        return { kind: 'success', text: renderBackfillSummary(outcome) }
      }
      const range = resolveRangeKey(raw)
      if (range === null) {
        return {
          kind: 'error',
          text: `Unknown range "${raw}". Usage: /llm-stats [${Object.keys(RANGES).join('|')}] (short: d|w|m)`,
        }
      }
      const window = rangeWindow(range, now())
      const report = renderReport(range, aggregate(store.readAll(), window))
      return { kind: 'success', text: report }
    },
  }), 'dsh-llm-stats: /llm-stats command')

  ctx.effect(() => () => {
    ui.dispose()
    clearInterval(compactor)
    clearTimeout(firstCompact)
    store.close()
  }, 'dsh-llm-stats: stop compaction timers and close the ledger')

  // ---- Web panel data plane ----
  // The client half (lib/client.js) mounts the sidebar entry and the main
  // panel. Routes reuse the same live store/now snapshot created above, so a
  // panel request and a /llm-stats invocation report one ledger. The
  // delayed-service pattern keeps bare harnesses and hosts without a
  // connection service working while registering as soon as it appears;
  // `inject?.` keeps seams without the dynamic-scope helper mounting too.
  ctx.inject?.(['connection'], (cctx: Context) => {
    registerPanelRpc(cctx, { store, now })
  })
}
