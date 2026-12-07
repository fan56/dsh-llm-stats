/**
 * Client (browser) half of `@aiwayds/dsh-llm-stats` — the sidebar usage
 * panel (0.10.0).
 *
 * The host half records the ledger and serves the numeric panel payload at
 * `/api/llm-stats/report` (see src/panel-rpc.ts). This artifact mounts the
 * `sidebar.panellist` entry and the keyed `main` panel, then renders the six
 * shipped ranges (day / week / month / 3m / 6m / 12m), token totals, cache
 * hit, per-day bars, and the per-model table. Data loads on first open and on
 * manual refresh only — the panel never polls the host.
 *
 * Mount mechanism: the host client-module scan admits this package because
 * package.json declares `dsh.client.platform: "web"` + `exports["./client"]`;
 * the browser module table evaluates this artifact as a CLASSIC script
 * registering a lazy factory with `window.__ModuleLoader__.load`. Slot
 * registration uses `ctx.slots.inject(slot, factory)` because the slot
 * owners — ui-layout's `main` and ui-sidebar's `sidebar.panellist` — declare
 * their slots when they mount, which can follow this activation (the same
 * pattern the dsh-topics-memory and dsh-subagent-registry precedents use).
 *
 * Artifact form: this is a global IIFE — no imports, no exports, no bundler.
 * React comes from the browser module table (`require('react')`); styles are
 * a scoped stylesheet registered in `apply` and removed with the plugin
 * fiber; every color reads the host theme tokens (`--dsw-alias-*`). Copy is
 * bilingual (zh/en) through the Client locale service; English stays in
 * sentence case.
 */
void (function llmStatsPanel() {
  /** Package name; also the id this Client artifact must register its factory under. */
  const PACKAGE = '@aiwayds/dsh-llm-stats';
  /** Panel id: the `main` keyed slot AND the `sidebar.panellist` entry id — the pair host `selectPanel` requires. */
  const PANEL_ID = 'llm-stats';
  /** Locale dictionary namespace owned by this panel. */
  const NS = 'llmStatsPanel';
  /** Nav order: after the first-party pages (10) and the registry precedents (50/60/70). */
  const PANEL_ORDER = 80;
  /** RPC namespace the host half serves (src/panel-rpc.ts PANEL_API_PREFIX). */
  const RPC_NAMESPACE = 'llm-stats';
  /** Ranges the range switcher offers, in display order. */
  const RANGE_KEYS = ['day', 'week', 'month', '3m', '6m', '12m'];

  const loader = globalThis.__ModuleLoader__;
  if (loader === undefined) return;

  /** Simplified Chinese copy. */
  const zh = {
    panelTitle: 'LLM 用量',
    refresh: '刷新',
    refreshedAt: '更新于 {time}',
    loading: '正在读取用量台账…',
    loadFailed: '读取用量台账失败：',
    ledgerEmpty: '台账还是空的 — 完成第一轮对话后这里会出现统计。',
    ledgerHint: '宿主机上任何挂载了 dsh-llm-stats 的进程都会写入同一份台账。',
    rangeToday: '今天',
    rangeWeek: '近 7 天',
    rangeMonth: '近 30 天',
    range3m: '近 3 个月',
    range6m: '近 6 个月',
    range12m: '近 12 个月',
    statSessions: '会话',
    statTurns: '轮次',
    statRequests: '请求',
    statSteps: '步数',
    statIn: '输入',
    statCacheHit: '缓存命中',
    statOut: '输出',
    statTotal: '总计',
    statModelTime: '模型耗时',
    statToolTime: '工具耗时',
    statToolCalls: '工具调用',
    statTtft: '首字延迟',
    statTokPerSec: '解码速度',
    statTools: '工具',
    statTime: '耗时',
    byModel: '按模型',
    modelColumn: '模型',
    columnIn: '输入',
    columnOut: '输出',
    columnCache: '缓存',
    columnReq: '请求',
    columnSteps: '步数',
    activity: '用量走势',
    noActivity: '该窗口内没有已记账的步骤。',
  };

  /** English copy; keys must match `zh` exactly. */
  const en = {
    panelTitle: 'LLM usage',
    refresh: 'Refresh',
    refreshedAt: 'Updated {time}',
    loading: 'Reading the usage ledger…',
    loadFailed: 'Could not read the usage ledger: ',
    ledgerEmpty: 'The ledger is empty — finish your first turn and the stats appear here.',
    ledgerHint: 'Every dsh process on this machine that mounts dsh-llm-stats feeds the same ledger.',
    rangeToday: 'Today',
    rangeWeek: 'Last 7 days',
    rangeMonth: 'Last 30 days',
    range3m: 'Last 3 months',
    range6m: 'Last 6 months',
    range12m: 'Last 12 months',
    statSessions: 'Sessions',
    statTurns: 'Turns',
    statRequests: 'Requests',
    statSteps: 'Steps',
    statIn: 'In',
    statCacheHit: 'Cache hit',
    statOut: 'Out',
    statTotal: 'Total',
    statModelTime: 'Model time',
    statToolTime: 'Tool time',
    statToolCalls: 'Tool calls',
    statTtft: 'First token',
    statTokPerSec: 'Decode',
    statTools: 'Tools',
    statTime: 'Time',
    byModel: 'By model',
    modelColumn: 'Model',
    columnIn: 'In',
    columnOut: 'Out',
    columnCache: 'Cache',
    columnReq: 'Req',
    columnSteps: 'Steps',
    activity: 'Activity',
    noActivity: 'No steps were recorded in this window.',
  };

  loader.load({
    id: PACKAGE,
    factory(require) {
      const React = require('react');
      const h = React.createElement;

      /** Guard a possibly-absent locale service; fall back to zh copy. */
      function bindLocale(ctx) {
        try {
          if (ctx?.locale?.bind !== undefined) {
            const t = ctx.locale.bind(NS);
            if (typeof t === 'function') return t;
          }
        } catch {
          // Fall through to the default dictionary.
        }
        return (key, params) => {
          let text = zh[key] ?? key;
          if (params !== undefined && typeof params === 'object') {
            for (const [name, value] of Object.entries(params)) {
              text = text.replaceAll(`{${name}}`, String(value));
            }
          }
          return text;
        };
      }

      /** Compact token count (same grammar as the host renderer): 517 / 12.2K / 1.2M. */
      function formatTokens(n) {
        const scaled = (v) => (v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
        if (n < 1_000) return String(n);
        if (n >= 999_500) return `${scaled(n / 1_000_000)}M`;
        return `${scaled(n / 1_000)}K`;
      }

      /** Compact duration: 45.2s under a minute, 2m42s to an hour, 3h12m from there. */
      function formatDuration(ms) {
        const s = ms / 1_000;
        if (s < 60) return `${Math.round(s * 10) / 10}s`;
        const whole = Math.round(s);
        if (whole < 3_600) return `${Math.floor(whole / 60)}m${whole % 60}s`;
        return `${Math.floor(whole / 3_600)}h${Math.floor((whole % 3_600) / 60)}m`;
      }

      const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      /** Short local date label: `Sep 1`. */
      function formatDate(t) {
        const d = new Date(t);
        return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
      }

      /** Time-of-day label for the refresh stamp: `14:05`. */
      function formatClock(t) {
        const d = new Date(t);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      }

      /** Cache-hit cell: `86%`, or `—` when nothing was billed. */
      function hitCell(hit) {
        return hit === null || hit === undefined ? '—' : `${hit}%`;
      }

      /** Stroke icon helper shared by the sidebar mark and header glyph. */
      function strokeIcon(size, paths) {
        return h('svg', {
          viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
          className: 'lss-svg', 'aria-hidden': 'true',
        }, ...paths.map(([tag, attrs]) => h(tag, attrs)));
      }

      /** The sidebar nav icon: a small bar-chart mark. */
      function PanelIcon(props) {
        const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 16;
        return strokeIcon(size, [
          ['path', { d: 'M4 20V10' }],
          ['path', { d: 'M10 20V4' }],
          ['path', { d: 'M16 20v-7' }],
          ['path', { d: 'M22 20H2' }],
        ]);
      }

      /**
       * Authenticated RPC wrapper: the same call shape the topics-memory
       * panel uses — `connection.rpc.call('/api', '<ns>/<endpoint>', payload)`.
       */
      async function fetchPanelData(connection, endpoint, payload = {}) {
        const result = await connection.rpc.call('/api', `${RPC_NAMESPACE}/${endpoint}`, payload);
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      }

      /** One overview stat card. */
      function StatCard(t, label, value, note) {
        return h('div', { className: 'lss-card lss-stat' },
          h('div', { className: 'lss-stat-value' }, value),
          h('div', { className: 'lss-stat-label' }, label),
          note === undefined ? null : h('div', { className: 'lss-stat-note' }, note));
      }

      /** The panel page: topbar + range switcher + totals + bars + model table. */
      function LlmStatsPanel(props) {
        const t = bindLocale(props?.ctx);
        const [range, setRange] = React.useState('week');
        const [report, setReport] = React.useState(null);
        const [ledgerEmpty, setLedgerEmpty] = React.useState(false);
        const [phase, setPhase] = React.useState('loading'); // loading | ready | failed
        const [failure, setFailure] = React.useState('');
        const [refreshedAt, setRefreshedAt] = React.useState(null);
        const loadRef = React.useRef(0);

        const load = React.useCallback((which) => {
          const seq = ++loadRef.current;
          setPhase((prev) => (prev === 'ready' ? 'ready' : 'loading'));
          (async () => {
            try {
              const connection = props?.connection;
              const ledger = await fetchPanelData(connection, 'ledger', {});
              setLedgerEmpty((ledger?.steps ?? 0) === 0);
              let next = null;
              if ((ledger?.steps ?? 0) > 0) {
                next = await fetchPanelData(connection, 'report', { range: which });
              }
              if (loadRef.current !== seq) return;
              setReport(next);
              setRefreshedAt(Date.now());
              setFailure('');
              setPhase('ready');
            } catch (error) {
              if (loadRef.current !== seq) return;
              setFailure(error instanceof Error ? error.message : String(error));
              setPhase('failed');
            }
          })();
        }, [props?.connection]);

        React.useEffect(() => {
          load(range);
        }, [range, load]);

        const totals = report?.totals;
        const bars = report?.perDay ?? [];
        const maxTokens = bars.length > 0 ? Math.max(...bars.map((b) => b.tokens)) : 0;
        const models = report?.perModel ?? [];
        const timeCards = [];
        if ((totals?.llmMs ?? 0) > 0) timeCards.push(StatCard(t, t('statModelTime'), formatDuration(totals.llmMs)));
        if ((totals?.toolMs ?? 0) > 0) timeCards.push(StatCard(t, t('statToolTime'), formatDuration(totals.toolMs), `${totals.tools} ${t('statToolCalls')}`));
        if ((totals?.ttftSamples ?? 0) > 0) timeCards.push(StatCard(t, t('statTtft'), formatDuration(totals.ttftMs)));
        if ((totals?.tokPerSec ?? null) !== null && (totals?.tokPerSec ?? null) !== undefined) {
          timeCards.push(StatCard(t, t('statTokPerSec'), `${Math.round(totals.tokPerSec * 10) / 10} tok/s`));
        }

        return h('div', { className: 'lss-panel' },
          h('header', { className: 'lss-topbar' },
            h('div', { className: 'lss-title' }, h(PanelIcon, { size: 16 }), h('h1', { className: 'lss-h1' }, t('panelTitle'))),
            h('div', { className: 'lss-topbar-right' },
              refreshedAt === null ? null : h('span', { className: 'lss-stamp' }, t('refreshedAt', { time: formatClock(refreshedAt) })),
              h('button', { type: 'button', className: 'lss-refresh', onClick: () => load(range) }, t('refresh')))),
          h('nav', { className: 'lss-ranges', role: 'tablist', 'aria-label': t('panelTitle') },
            ...RANGE_KEYS.map((key) => h('button', {
              key,
              type: 'button',
              role: 'tab',
              'aria-selected': range === key ? 'true' : 'false',
              className: range === key ? 'lss-range lss-range-active' : 'lss-range',
              onClick: () => setRange(key),
            }, t(`range${key === 'day' ? 'Today' : key === 'week' ? 'Week' : key === 'month' ? 'Month' : key === '3m' ? '3m' : key === '6m' ? '6m' : '12m'}`)))),
          h('div', { className: 'lss-body' },
            phase === 'loading' && report === null ? h('div', { className: 'lss-note' }, t('loading')) : null,
            phase === 'failed' ? h('div', { className: 'lss-error' }, t('loadFailed') + failure) : null,
            phase !== 'failed' && ledgerEmpty && report === null ? h('div', { className: 'lss-empty' },
              h('p', { className: 'lss-empty-title' }, t('ledgerEmpty')),
              h('p', { className: 'lss-empty-note' }, t('ledgerHint'))) : null,
            report !== null && totals !== null && totals !== undefined && totals.steps === 0
              ? h('div', { className: 'lss-empty' }, h('p', { className: 'lss-empty-title' }, t('noActivity'))) : null,
            report !== null && totals !== undefined && totals.steps > 0 ? [
              h('section', { key: 'stats', className: 'lss-grid' },
                StatCard(t, t('statSessions'), String(totals.sessions)),
                StatCard(t, t('statTurns'), String(totals.turns)),
                StatCard(t, t('statRequests'), String(totals.requests)),
                StatCard(t, t('statSteps'), String(totals.steps))),
              h('section', { key: 'tokens', className: 'lss-grid' },
                StatCard(t, t('statIn'), formatTokens(totals.billedIn)),
                StatCard(t, t('statCacheHit'), hitCell(totals.cacheHit)),
                StatCard(t, t('statOut'), formatTokens(totals.out)),
                StatCard(t, t('statTotal'), formatTokens(totals.total))),
              timeCards.length > 0 ? h('section', { key: 'time', className: 'lss-grid' }, ...timeCards) : null,
              bars.length > 0 ? h('section', { key: 'bars', className: 'lss-card' },
                h('h2', { className: 'lss-card-title' }, t('activity')),
                h('div', { className: 'lss-bars' }, ...bars.map((bar) => h('div', { key: bar.t, className: 'lss-bar-row' },
                  h('span', { className: 'lss-bar-date' }, formatDate(bar.t)),
                  h('span', { className: 'lss-bar-track' },
                    h('span', {
                      className: 'lss-bar-fill',
                      style: { width: `${maxTokens > 0 ? Math.max(2, Math.round(bar.tokens / maxTokens * 100)) : 0}%` },
                    })),
                  h('span', { className: 'lss-bar-tokens' }, formatTokens(bar.tokens)))))) : null,
              models.length > 0 ? h('section', { key: 'models', className: 'lss-card' },
                h('h2', { className: 'lss-card-title' }, t('byModel')),
                h('table', { className: 'lss-table' },
                  h('thead', null, h('tr', null,
                    h('th', null, t('modelColumn')),
                    h('th', { className: 'lss-num' }, t('columnIn')),
                    h('th', { className: 'lss-num' }, t('columnOut')),
                    h('th', { className: 'lss-num' }, t('columnCache')),
                    h('th', { className: 'lss-num' }, t('columnReq')),
                    h('th', { className: 'lss-num' }, t('columnSteps')))),
                  h('tbody', null, ...models.map((row) => h('tr', { key: row.model },
                    h('td', { className: 'lss-model' }, row.model),
                    h('td', { className: 'lss-num' }, formatTokens(row.billedIn)),
                    h('td', { className: 'lss-num' }, formatTokens(row.out)),
                    h('td', { className: 'lss-num' }, hitCell(row.cacheHit)),
                    h('td', { className: 'lss-num' }, String(row.requests)),
                    h('td', { className: 'lss-num' }, String(row.steps))))))) : null,
            ] : null));
      }

      /** Scoped stylesheet — every color reads the host theme tokens. */
      const PANEL_CSS = `
.lss-panel{box-sizing:border-box;height:100%;min-width:0;overflow:auto;display:flex;flex-direction:column;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.55;background:var(--dsw-alias-bg-layer-base, transparent)}
.lss-panel *{box-sizing:border-box;margin:0;padding:0}
.lss-svg{flex:none}
.lss-topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 24px;height:52px;flex:none;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.lss-title{display:flex;align-items:center;gap:8px;color:var(--dsw-alias-brand-primary)}
.lss-h1{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.lss-topbar-right{display:flex;align-items:center;gap:10px}
.lss-stamp{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.lss-refresh{min-height:28px;padding:0 12px;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);cursor:pointer}
.lss-refresh:hover:not(:disabled){border-color:var(--dsw-alias-border-l4)}
.lss-refresh:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.lss-ranges{display:flex;flex-wrap:wrap;gap:6px;padding:12px 24px 0;flex:none}
.lss-range{min-height:28px;padding:0 12px;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);background:transparent;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;cursor:pointer}
.lss-range:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}
.lss-range-active{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.lss-range:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.lss-body{display:flex;flex-direction:column;gap:16px;padding:16px 24px 32px;flex:1 1 auto}
.lss-note,.lss-error{padding:12px 16px;border-radius:var(--dsw-radius-md);font-size:13px}
.lss-note{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.lss-error{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1));border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 25%,transparent);white-space:pre-wrap;overflow-wrap:anywhere}
.lss-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:48px 24px;border:1px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,var(--dsw-radius-md))}
.lss-empty-title{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary);max-width:420px}
.lss-empty-note{font-size:12px;color:var(--dsw-alias-label-tertiary);max-width:420px}
.lss-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.lss-card{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);padding:14px 16px}
.lss-stat{display:flex;flex-direction:column;gap:2px}
.lss-stat-value{font-size:20px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.lss-stat-label{font-size:12px;color:var(--dsw-alias-label-secondary)}
.lss-stat-note{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.lss-card-title{margin-bottom:10px;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.lss-bars{display:flex;flex-direction:column;gap:4px}
.lss-bar-row{display:grid;grid-template-columns:72px minmax(0,1fr) 64px;align-items:center;gap:8px}
.lss-bar-date{font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.lss-bar-track{height:12px;border-radius:3px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.lss-bar-fill{display:block;height:100%;border-radius:3px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 75%,transparent)}
.lss-bar-tokens{font-size:11px;color:var(--dsw-alias-label-secondary);text-align:right;font-variant-numeric:tabular-nums}
.lss-table{width:100%;border-collapse:collapse;font-size:13px}
.lss-table th{text-align:left;font-size:11px;font-weight:500;color:var(--dsw-alias-label-tertiary);padding:4px 8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lss-table td{padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l2, transparent);color:var(--dsw-alias-label-primary)}
.lss-table tr:last-child td{border-bottom:none}
.lss-num{text-align:right;font-variant-numeric:tabular-nums}
.lss-model{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;overflow-wrap:anywhere}
`;

      /** Required browser services; connection may be absent on bare hosts. */
      const inject = ['slots', 'connection', 'locale'];

      /**
       * Register the sidebar entry and the panel.
       * @param ctx - browser services (`slots`/`connection`/`locale`).
       */
      function apply(ctx) {
        ctx.effect(() => {
          const doc = globalThis.document;
          if (doc === undefined) return;
          const style = doc.createElement('style');
          style.dataset.plugin = PACKAGE;
          style.textContent = PANEL_CSS;
          doc.head.append(style);
          return () => { style.remove(); };
        }, 'llm-stats: panel style');
        if (ctx.locale?.register !== undefined) {
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'llm-stats: dictionaries');
        }
        // `slots.inject` rather than a bare `register`: the slot owners
        // (ui-layout `main`, ui-sidebar `sidebar.panellist`) declare their
        // slots when they mount, which can follow this activation.
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, () => h(LlmStatsPanel, { connection: ctx.connection, ctx })));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, label: zh.panelTitle, order: PANEL_ORDER }, PanelIcon));
      }

      return { inject, apply };
    },
  });
})();
