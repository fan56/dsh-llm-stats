/**
 * Web panel data plane: exact `/api/llm-stats/report` route for the Client
 * half's sidebar page (dsh-llm-stats 0.10.0).
 *
 * The route reuses the live StatsStore the host half already owns — the same
 * store the `/llm-stats` command reads — so a panel request and a command
 * invocation report the same ledger. Payload is numeric JSON; the Client
 * renders its own visuals and never re-parses markdown.
 *
 * Envelope: the official `client-request` schema from
 * `@deepseek-ai/dsh-client-connection` when resolvable (the same pattern the
 * dsh-topics-memory / dsh-orchestrator panels use), with a structural
 * fallback so bare harnesses and hosts without the schema package keep a
 * working, validated route. A context without `connection.fetch.register`
 * (bare test harness, non-web hosts) silently skips registration.
 *
 * @module @aiwayds/dsh-llm-stats/panel-rpc
 */

import { aggregate, foldWeekly, type RangeAggregate } from './aggregate.ts'
import { rangeWindow } from './aggregate.ts'
import { cacheHitPercent } from './render.ts'
import { DAILY_BAR_MAX_DAYS, isRangeKey, RANGES, type RangeKey } from './types.ts'
import type { StatsStore } from './store.ts'

/** Path prefix of the panel routes. */
export const PANEL_API_PREFIX = '/api/llm-stats'
/** Endpoints the panel reads. */
export const PANEL_ENDPOINTS = ['report', 'ledger'] as const
/** Type of the panel report payload the Client renders. */
export interface PanelReport {
  /** The range key the aggregate covers. */
  range: RangeKey
  /** Human label of the range (`today`, `last 7 days`, …). */
  label: string
  /** Half-open window bounds, epoch ms. */
  window: { start: number, end: number }
  /** Whole-window totals (numeric only; cache hit precomputed as `cacheHit`). */
  totals: {
    sessions: number
    turns: number
    requests: number
    steps: number
    /** Billed prompt-side input: uncached + cache read + cache write. */
    billedIn: number
    /** Uncached prompt input tokens. */
    tin: number
    /** Cache-read tokens. */
    cr: number
    /** Cache-write tokens. */
    cw: number
    /** Output tokens. */
    out: number
    /** Billed input + output. */
    total: number
    /** Cache-hit percent, null when nothing was billed. */
    cacheHit: number | null
    /** Summed model wall time, ms. */
    llmMs: number
    /** Summed resolved tool wall time, ms. */
    toolMs: number
    /** Resolved tool calls. */
    tools: number
    /** Average first-token latency, ms; null without samples. */
    ttftMs: number | null
    /** Steps carrying a first-token reading. */
    ttftSamples: number
    /** Average decode throughput, tok/s; null without decode-timed steps. */
    tokPerSec: number | null
  }
  /** Per-model rows, billed tokens descending, usageless rows dropped. */
  perModel: Array<{
    model: string
    /** Ledger steps billed to the model (totals.steps partitions by model). */
    steps: number
    tin: number
    cr: number
    cw: number
    out: number
    /** Billed prompt-side input. */
    billedIn: number
    /** Cache-hit percent, null when nothing was billed. */
    cacheHit: number | null
    requests: number
    /** Model wall time, ms. */
    llmMs: number
  }>
  /** Daily bars (or Monday-aligned weekly folds for long ranges). */
  perDay: Array<{
    /** Bucket start, epoch ms (local midnight or a Monday). */
    t: number
    /** Bucket end, epoch ms (exclusive). */
    end: number
    /**
     * Legacy bucket measure: uncached input + output (TUI activity-bar
     * semantics, unchanged since 0.10.0 — excludes cache read/write).
     */
    tokens: number
    /** Billed prompt-side input of the bucket (uncached + cache read + write). */
    in: number
    /** Output tokens of the bucket. */
    out: number
  }>
}

class PanelRpcError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'PanelRpcError'
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

let clientRequestSchemaPromise: Promise<{ clientRequestSchema: { safeParse(raw: unknown): { success: boolean, data?: unknown } } }> | undefined

function loadClientRequestSchema() {
  clientRequestSchemaPromise ??= import('@deepseek-ai/dsh-client-connection' as string)
    .then(module => module as { clientRequestSchema: { safeParse(raw: unknown): { success: boolean, data?: unknown } } })
    .catch((error) => {
      clientRequestSchemaPromise = undefined
      throw error
    })
  return clientRequestSchemaPromise
}

/**
 * Structural equivalent used when the optional host schema package is not
 * resolvable — the same fallback contract dsh-topics-memory established.
 */
export function parseClientRequestFallback(raw: unknown, expectedMethod: string): { success: boolean, data?: { type: 'client-request', rpcId: string, method: string, payload: unknown } } {
  if (!isRecord(raw) || raw.type !== 'client-request' || typeof raw.rpcId !== 'string' || raw.rpcId.trim() === '') {
    return { success: false }
  }
  if (typeof raw.method !== 'string' || raw.method !== expectedMethod) return { success: false }
  return {
    success: true,
    data: { type: 'client-request', rpcId: raw.rpcId, method: raw.method, payload: raw.payload },
  }
}

async function parseClientRequest(raw: unknown, expectedMethod: string, onFallback?: (message: string) => void): Promise<{ success: boolean, data?: { type: 'client-request', rpcId: string, method: string, payload: unknown } }> {
  let schema: { clientRequestSchema: { safeParse(raw: unknown): { success: boolean, data?: unknown } } }
  try {
    schema = await loadClientRequestSchema()
  } catch {
    if (onFallback) onFallback('clientRequestSchema 不可用，llm-stats 面板路由启用结构化兜底校验')
    return parseClientRequestFallback(raw, expectedMethod)
  }
  return schema.clientRequestSchema.safeParse(raw) as { success: boolean, data?: { type: 'client-request', rpcId: string, method: string, payload: unknown } }
}

/** `report` payload: `{ range }` with a shipped range key. */
function rangeOf(payload: unknown): RangeKey {
  if (!isRecord(payload) || Object.keys(payload).length !== 1 || payload.range === undefined) {
    throw new PanelRpcError('invalid_input', '该端点只接受 { range } 参数')
  }
  if (typeof payload.range !== 'string' || !isRangeKey(payload.range)) {
    throw new PanelRpcError('invalid_input', `未知 range：${String(payload.range)}`)
  }
  return payload.range
}

/** `ledger` payload: empty. */
function requireEmptyPayload(payload: unknown): void {
  if (payload === null || payload === undefined) return
  if (isRecord(payload) && Object.keys(payload).length === 0) return
  throw new PanelRpcError('invalid_input', '该端点不接受参数')
}

function failureOf(error: unknown): { code: string, message: string, details: Record<string, never> } {
  if (error instanceof PanelRpcError) return { code: error.code, message: error.message, details: {} }
  return {
    code: 'io_error',
    message: error instanceof Error ? error.message : String(error),
    details: {},
  }
}

/** Map one range aggregate onto the numeric panel payload. */
export function buildPanelReport(range: RangeKey, agg: RangeAggregate): PanelReport {
  const totals = agg.totals
  const billedIn = totals.tin + totals.cr + totals.cw
  const decode = totals.decMs > 0 ? totals.decTk / (totals.decMs / 1_000) : null
  return {
    range,
    label: RANGES[range].label,
    window: { start: agg.window.start, end: agg.window.end },
    totals: {
      sessions: totals.sessions,
      turns: totals.turns,
      requests: totals.requests,
      steps: totals.steps,
      billedIn,
      tin: totals.tin,
      cr: totals.cr,
      cw: totals.cw,
      out: totals.out,
      total: billedIn + totals.out,
      cacheHit: cacheHitPercent(totals),
      llmMs: totals.llmMs,
      toolMs: totals.toolMs,
      tools: totals.tools,
      ttftMs: totals.ttftSamples > 0 ? totals.ttftMs / totals.ttftSamples : null,
      ttftSamples: totals.ttftSamples,
      tokPerSec: decode !== null && Number.isFinite(decode) ? decode : null,
    },
    perModel: agg.byModel
      .filter(row => row.requests > 0 || row.tin + row.cr + row.cw + row.out > 0)
      .map(row => ({
        model: row.model,
        steps: row.steps,
        tin: row.tin,
        cr: row.cr,
        cw: row.cw,
        out: row.out,
        billedIn: row.tin + row.cr + row.cw,
        cacheHit: cacheHitPercent(row),
        requests: row.requests,
        llmMs: row.llmMs,
      })),
    perDay: RANGES[range].days > DAILY_BAR_MAX_DAYS ? foldWeekly(agg.byDay) : agg.byDay,
  }
}

/**
 * Register the panel routes. Called through `ctx.inject(['connection'], …)`
 * in index.ts; a seam-less context or a host without `connection.fetch`
 * returns without registering (the panel shows its connection error state).
 * @param ctx - the connection-scoped context (`ctx.connection` required).
 * @param data - the live store and clock already owned by the host half.
 */
export function registerPanelRpc(ctx: { connection?: { fetch?: { register?: (route: unknown) => void } }, logger?: { warn?: (message: string) => void, error?: (message: string) => void } }, data: { store: StatsStore, now: () => number }): void {
  const connection = ctx.connection
  if (connection?.fetch?.register === undefined) return
  const warn = (message: string): void => {
    try {
      const logger = ctx.logger
      const sink = logger?.warn ?? logger?.error
      sink?.call(logger, message)
    } catch {
      // contained — a missing/broken logger must not break the routes
    }
  }
  const handlers: Record<(typeof PANEL_ENDPOINTS)[number], (payload: unknown) => unknown> = {
    report: (payload) => {
      const range = rangeOf(payload)
      const window = rangeWindow(range, data.now())
      return buildPanelReport(range, aggregate(data.store.readAll(), window))
    },
    ledger: (payload) => {
      requireEmptyPayload(payload)
      const records = data.store.readAll()
      const earliest = records.length > 0 ? Math.min(...records.map(r => r.t)) : null
      return { steps: records.length, earliest }
    },
  }
  for (const endpoint of PANEL_ENDPOINTS) {
    const path = `${PANEL_API_PREFIX}/${endpoint}`
    const method = path.slice('/api/'.length)
    connection.fetch.register({
      path,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request: Request): Promise<Response> {
        if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
          return Response.json({ error: 'unsupported_media_type' }, { status: 415 })
        }
        let raw: unknown
        try {
          raw = await request.json()
        } catch {
          return Response.json({ error: 'invalid_json' }, { status: 400 })
        }
        let rpcId = isRecord(raw) && typeof raw.rpcId === 'string' ? raw.rpcId : undefined
        try {
          const envelope = await parseClientRequest(raw, method, warn)
          if (!envelope.success || envelope.data === undefined || envelope.data.method !== method) {
            return Response.json({ error: 'invalid_rpc_envelope' }, { status: 400 })
          }
          rpcId = envelope.data.rpcId
          request.signal.throwIfAborted()
          const value = await handlers[endpoint](envelope.data.payload)
          return Response.json({ type: 'server-response', rpcId, result: { ok: true, value } })
        } catch (error) {
          return Response.json({
            type: 'server-response',
            rpcId,
            result: { ok: false, error: failureOf(error) },
          })
        }
      },
    })
  }
}
