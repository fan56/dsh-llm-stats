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
 * fiber. Chart ink (lines, dots, slices, swatches, gradient stops, hit
 * fills) is a panel-owned literal palette (`.lss-pal-N` + fixed hex), never
 * host theme tokens — a desktop shell ships a near-black light-branch brand
 * token, which rendered every var()-driven chart color black before 0.10.5.
 * Text, borders, and backgrounds still read the host theme tokens
 * (`--dsw-alias-*`). Copy is bilingual (zh/en) through the Client locale
 * service; English stays in sentence case.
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
  /** Cordis configForms entry id matching cordis.patch.yml. */
  const CONFIG_ENTRY_ID = 'dsh-llm-stats';
  /** Default and minimum retention days (kept in sync with src/index.ts). */
  const DEFAULT_RETENTION_DAYS = 365;
  const MIN_RETENTION_DAYS = 7;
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
    trendTotal: '总量',
    trendIn: '输入',
    trendOut: '输出',
    trendCacheHit: '缓存命中',
    trendEmpty: '该窗口内没有已记账的步骤。',
    trendTooltipTotal: '总量 {tokens}',
    trendTooltipIn: '输入 {tokens}',
    trendTooltipOut: '输出 {tokens}',
    trendTooltipCache: '缓存命中 {hit}',
    distribution: '模型分布',
    distributionEmpty: '该窗口内没有模型用量。',
    legendShare: '{share}%',
    sort: '排序',
    sortByCache: '点击「缓存」列切换排序',
    noActivity: '该窗口内没有已记账的步骤。',
    settingsTitle: 'LLM 用量设置',
    settingsDesc: '调整会立即生效，无需重启。',
    settingsSidebarLabel: '显示在左侧导航栏',
    settingsSidebarDesc: '关闭后仅隐藏侧边栏入口，用量面板仍可从下方按钮或命令打开。',
    settingsModeLabel: '记录 LLM 用量',
    settingsModeDesc: '关闭后暂停写入新记录，历史统计和清理任务不受影响。',
    settingsRetentionLabel: '数据保留天数',
    settingsRetentionDesc: '清理时会丢弃早于该天数的记录（至少 7 天）。',
    settingsRetentionUnit: '天',
    settingsApply: '保存',
    settingsOpenPanel: '打开 LLM 用量看板',
    settingsSaved: '已保存',
    settingsSaving: '保存中…',
    settingsConflict: '配置已被其他地方修改，请重试。',
    settingsFailed: '保存失败：',
    settingsRetentionInvalid: '请输入不小于 7 的整数。',
    settingsUnavailable: '当前宿主未提供配置表单服务，无法在此修改设置。',
    settingsLoadError: '无法读取当前配置，请稍后重试。',
    settingsStateOn: '已开启',
    settingsStateOff: '已关闭',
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
    trendTotal: 'Total',
    trendIn: 'In',
    trendOut: 'Out',
    trendCacheHit: 'Cache hit',
    trendEmpty: 'No steps were recorded in this window.',
    trendTooltipTotal: 'Total {tokens}',
    trendTooltipIn: 'In {tokens}',
    trendTooltipOut: 'Out {tokens}',
    trendTooltipCache: 'Cache hit {hit}',
    distribution: 'Model share',
    distributionEmpty: 'No model usage in this window.',
    legendShare: '{share}%',
    sort: 'Sort',
    sortByCache: 'Click the Cache column header to toggle sorting',
    noActivity: 'No steps were recorded in this window.',
    settingsTitle: 'LLM usage settings',
    settingsDesc: 'Changes take effect immediately without a restart.',
    settingsSidebarLabel: 'Show in left sidebar',
    settingsSidebarDesc: 'Hiding the sidebar entry keeps the dashboard available via the button below or commands.',
    settingsModeLabel: 'Record LLM usage',
    settingsModeDesc: 'Turning this off pauses new entries while existing stats and compaction keep working.',
    settingsRetentionLabel: 'Retention days',
    settingsRetentionDesc: 'Compaction drops records older than this many days (minimum 7).',
    settingsRetentionUnit: 'days',
    settingsApply: 'Save',
    settingsOpenPanel: 'Open LLM usage dashboard',
    settingsSaved: 'Saved',
    settingsSaving: 'Saving…',
    settingsConflict: 'Configuration changed elsewhere. Please try again.',
    settingsFailed: 'Save failed: ',
    settingsRetentionInvalid: 'Enter a whole number of at least 7.',
    settingsUnavailable: 'Configuration forms are unavailable on this host, so settings cannot be edited here.',
    settingsLoadError: 'Could not read current configuration. Please try again later.',
    settingsStateOn: 'On',
    settingsStateOff: 'Off',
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

      /**
       * Categorical palette size. Colors live in CSS as `.lss-pal-0..7`
       * classes (each sets `--lss-pal`) so the dark brightening layer can
       * override them without re-reading tokens from JS. SVG presentation
       * attributes do not resolve `var()`/`color-mix()` in Chromium, so
       * every chart color must route through a CSS rule.
       */
      const PALETTE_SIZE = 8;

      /** Largest round tick ≤ max for the y axis (1/2/5×10^k grammar). */
      function niceCeil(max) {
        if (max <= 0) return 1;
        const exp = Math.floor(Math.log10(max));
        const base = Math.pow(10, exp);
        for (const m of [1, 2, 5, 10]) {
          if (m * base >= max) return m * base;
        }
        return 10 * base;
      }

      /** Donut slice path: clockwise arc from angle a0 to a1 (radians), outer r0 / inner r1. */
      function arcPath(cx, cy, r0, r1, a0, a1) {
        const large = a1 - a0 > Math.PI ? 1 : 0;
        const x = (r, a) => cx + r * Math.sin(a);
        const y = (r, a) => cy - r * Math.cos(a);
        return [
          `M ${x(r0, a0)} ${y(r0, a0)}`,
          `A ${r0} ${r0} 0 ${large} 1 ${x(r0, a1)} ${y(r0, a1)}`,
          `L ${x(r1, a1)} ${y(r1, a1)}`,
          `A ${r1} ${r1} 0 ${large} 0 ${x(r1, a0)} ${y(r1, a0)}`,
          'Z',
        ].join(' ');
      }

      /** Straight polyline path through points, always drawing zero buckets at 0. */
      function linePath(points) {
        return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
      }

      /** Smooth area path under a series: line + baseline close. */
      function areaPath(points, baseY) {
        if (points.length === 0) return '';
        const down = points.slice().reverse().map((p) => `L ${p.x} ${baseY}`);
        return `${linePath(points)} ${down.join(' ')} Z`;
      }

      /** Total-per-bucket points for the gradient area. */
      function totalsOf(bars) {
        return bars.map((bar) => bar.in + bar.out);
      }

      /**
       * Trend chart: smooth-free SVG line/area chart. Two colored series
       * (in = brand, out = success) over a soft total gradient area, x date
       * labels, y token ticks, hover crosshair + tooltip.
       */
      function TrendChart(props) {
        const { bars, t } = props;
        const [hover, setHover] = React.useState(null);
        if (!bars || bars.length === 0) return h('div', { className: 'lss-empty-inline' }, t('trendEmpty'));
        const W = 720;
        const H = 240;
        const PAD_L = 56;
        const PAD_R = 12;
        const PAD_T = 14;
        const PAD_B = 28;
        const totals = totalsOf(bars);
        const max = niceCeil(Math.max(...totals));
        const innerW = W - PAD_L - PAD_R;
        const innerH = H - PAD_T - PAD_B;
        const x = (i) => PAD_L + (bars.length === 1 ? innerW / 2 : (i / (bars.length - 1)) * innerW);
        const y = (v) => PAD_T + innerH - (v / max) * innerH;
        const inPoints = bars.map((bar, i) => ({ x: x(i), y: y(bar.in) }));
        const outPoints = bars.map((bar, i) => ({ x: x(i), y: y(bar.out) }));
        const totalPoints = bars.map((p, i) => ({ x: x(i), y: y(totals[i]) }));
        const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
        const labelEvery = Math.max(1, Math.ceil(bars.length / 8));
        const onMove = (event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const rel = (event.clientX - rect.left) / rect.width * W;
          let best = 0;
          let bestD = Infinity;
          for (let i = 0; i < bars.length; i += 1) {
            const d = Math.abs(x(i) - rel);
            if (d < bestD) { bestD = d; best = i; }
          }
          setHover(best);
        };
        const hoverBar = hover !== null ? bars[hover] : null;
        const hoverTotal = hover !== null ? totals[hover] : 0;
        return h('div', { className: 'lss-chart-wrap' },
          h('svg', {
            className: 'lss-trend', viewBox: `0 0 ${W} ${H}`, role: 'img',
            onMouseMove: onMove, onMouseLeave: () => setHover(null),
          },
            h('defs', null,
              h('linearGradient', { id: 'lss-area-grad', x1: 0, y1: 0, x2: 0, y2: 1 },
                h('stop', { offset: '0%', className: 'lss-area-stop-top' }),
                h('stop', { offset: '100%', className: 'lss-area-stop-bottom' }))),
            ...ticks.map((v) => h('g', { key: v },
              h('line', { x1: PAD_L, x2: W - PAD_R, y1: y(v), y2: y(v), className: 'lss-gridline' }),
              h('text', { x: PAD_L - 8, y: y(v) + 4, className: 'lss-tick lss-tick-y', textAnchor: 'end' }, formatTokens(v)))),
            h('line', { x1: PAD_L, x2: W - PAD_R, y1: PAD_T + innerH, y2: PAD_T + innerH, className: 'lss-axisline' }),
            bars.map((bar, i) => (i % labelEvery === 0 || i === bars.length - 1
              ? h('text', { key: bar.t, x: x(i), y: H - 8, className: 'lss-tick lss-tick-x', textAnchor: i === 0 ? 'start' : i === bars.length - 1 ? 'end' : 'middle' }, formatDate(bar.t))
              : null)),
            h('path', { d: areaPath(totalPoints, PAD_T + innerH), fill: 'url(#lss-area-grad)' }),
            h('path', { d: linePath(inPoints), className: 'lss-line lss-line-in' }),
            h('path', { d: linePath(outPoints), className: 'lss-line lss-line-out' }),
            hover !== null ? h('g', { className: 'lss-hover' },
              h('line', { x1: x(hover), x2: x(hover), y1: PAD_T, y2: PAD_T + innerH, className: 'lss-crosshair' }),
              h('circle', { cx: x(hover), cy: y(bar_in_at(bars, hover)), r: 3.5, className: 'lss-dot lss-dot-in' }),
              h('circle', { cx: x(hover), cy: y(bar_out_at(bars, hover)), r: 3.5, className: 'lss-dot lss-dot-out' })) : null),
          hoverBar === null ? null : h('div', {
            className: 'lss-tooltip',
            style: { left: `${(x(hover) / W) * 100}%` },
          },
            h('div', { className: 'lss-tooltip-date' }, formatDate(hoverBar.t)),
            h('div', { className: 'lss-tooltip-row' }, h('span', { className: 'lss-dot-legend lss-dot-legend-in' }), t('trendTooltipIn', { tokens: formatTokens(hoverBar.in) })),
            h('div', { className: 'lss-tooltip-row' }, h('span', { className: 'lss-dot-legend lss-dot-legend-out' }), t('trendTooltipOut', { tokens: formatTokens(hoverBar.out) })),
            h('div', { className: 'lss-tooltip-row' }, t('trendTooltipTotal', { tokens: formatTokens(hoverTotal) }))),
          h('div', { className: 'lss-legend' },
            h('span', { className: 'lss-legend-item' }, h('span', { className: 'lss-dot-legend lss-dot-legend-in' }), t('trendIn')),
            h('span', { className: 'lss-legend-item' }, h('span', { className: 'lss-dot-legend lss-dot-legend-out' }), t('trendOut')),
            h('span', { className: 'lss-legend-item' }, h('span', { className: 'lss-dot-legend lss-dot-legend-area' }), t('trendTotal'))));
      }

      /** In value of bucket i (hover helper). */
      function bar_in_at(bars, i) { return bars[i].in; }
      /** Out value of bucket i (hover helper). */
      function bar_out_at(bars, i) { return bars[i].out; }

      /**
       * Model distribution donut: slices by billedIn (falls back to out when
       * every billedIn is zero), fixed palette order, center total, legend
       * with share per model, hover highlights the matching slice.
       */
      function ModelDonut(props) {
        const { models, totals, t } = props;
        const [hover, setHover] = React.useState(null);
        if (!models || models.length === 0) return h('div', { className: 'lss-empty-inline' }, t('distributionEmpty'));
        const measure = (row) => (row.billedIn > 0 ? row.billedIn : row.out);
        const values = models.map(measure);
        const sum = values.reduce((acc, v) => acc + v, 0);
        if (sum <= 0) return h('div', { className: 'lss-empty-inline' }, t('distributionEmpty'));
        const SIZE = 200;
        const R0 = 88;
        const R1 = 56;
        const CX = SIZE / 2;
        const CY = SIZE / 2;
        let angle = 0;
        const slices = models.map((row, i) => {
          const sweep = (values[i] / sum) * Math.PI * 2;
          const slice = { row, i, a0: angle, a1: angle + sweep, share: Math.round((values[i] / sum) * 100) };
          angle += sweep;
          return slice;
        });
        const active = hover !== null ? slices[hover] : null;
        return h('div', { className: 'lss-donut-wrap' },
          h('svg', { className: 'lss-donut', viewBox: `0 0 ${SIZE} ${SIZE}`, role: 'img' },
            ...slices.map((slice, i) => h('path', {
              key: slice.row.model,
              d: arcPath(CX, CY, R0, R1, slice.a0, slice.a1),
              className: hover === null ? `lss-slice lss-pal-${i % PALETTE_SIZE}` : hover === i ? `lss-slice lss-slice-active lss-pal-${i % PALETTE_SIZE}` : `lss-slice lss-slice-dim lss-pal-${i % PALETTE_SIZE}`,
              onMouseEnter: () => setHover(i),
              onMouseLeave: () => setHover(null),
            })),
            h('text', { x: CX, y: CY - 6, className: 'lss-donut-total', textAnchor: 'middle' }, formatTokens(sum)),
            h('text', { x: CX, y: CY + 14, className: 'lss-donut-label', textAnchor: 'middle' }, active === null ? t('statTotal') : active.row.model)),
          h('ul', { className: 'lss-donut-legend' },
            ...slices.map((slice, i) => h('li', {
              key: slice.row.model,
              className: hover === null ? 'lss-donut-legend-item' : hover === i ? 'lss-donut-legend-item lss-donut-legend-item-active' : 'lss-donut-legend-item',
              onMouseEnter: () => setHover(i),
              onMouseLeave: () => setHover(null),
            },
              h('span', { className: `lss-swatch lss-pal-${i % PALETTE_SIZE}` }),
              h('span', { className: 'lss-donut-legend-name' }, slice.row.model),
              h('span', { className: 'lss-donut-legend-share' }, t('legendShare', { share: String(slice.share) }))))));
      }

      /**
       * Cache-hit bar for one model row: colored fill (green ≥80, yellow
       * 50–79, orange-red <50), a neutral track when nothing was billed.
       */
      function cacheHitBar(hit) {
        if (hit === null || hit === undefined) {
          return h('span', { className: 'lss-hit lss-hit-none' }, '—');
        }
        const tone = hit >= 80 ? 'high' : hit >= 50 ? 'mid' : 'low';
        return h('span', { className: `lss-hit lss-hit-${tone}` },
          h('span', { className: 'lss-hit-track' },
            h('span', { className: 'lss-hit-fill', style: { width: `${Math.min(100, Math.max(0, hit))}%` } })),
          h('span', { className: 'lss-hit-value' }, `${hit}%`));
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
        const models = report?.perModel ?? [];
        const [sortByCache, setSortByCache] = React.useState(false);
        const sortedModels = React.useMemo(() => {
          if (!sortByCache) return models;
          return models.slice().sort((a, b) => {
            const ah = a.cacheHit === null || a.cacheHit === undefined ? -1 : a.cacheHit;
            const bh = b.cacheHit === null || b.cacheHit === undefined ? -1 : b.cacheHit;
            return bh - ah;
          });
        }, [models, sortByCache]);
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
              bars.length > 0 ? h('section', { key: 'trend', className: 'lss-card' },
                h('h2', { className: 'lss-card-title' }, t('activity')),
                h(TrendChart, { bars, t })) : null,
              models.length > 0 ? h('section', { key: 'donut', className: 'lss-card lss-card-donut' },
                h('h2', { className: 'lss-card-title' }, t('distribution')),
                h(ModelDonut, { models, totals, t })) : null,
              models.length > 0 ? h('section', { key: 'models', className: 'lss-card' },
                h('h2', { className: 'lss-card-title' }, t('byModel'),
                  ' ', h('span', { className: 'lss-sort-hint' }, t('sortByCache'))),
                h('table', { className: 'lss-table' },
                  h('thead', null, h('tr', null,
                    h('th', null, t('modelColumn')),
                    h('th', { className: 'lss-num' }, t('columnIn')),
                    h('th', { className: 'lss-num' }, t('columnOut')),
                    h('th', {
                      className: sortByCache ? 'lss-num lss-th-sortable lss-th-sorted' : 'lss-num lss-th-sortable',
                      onClick: () => setSortByCache((prev) => !prev),
                      role: 'button',
                      title: t('sortByCache'),
                    }, t('columnCache'), h('span', { className: 'lss-sort-arrow' }, sortByCache ? '▲' : '↕')),
                    h('th', { className: 'lss-num' }, t('columnReq')),
                    h('th', { className: 'lss-num' }, t('columnSteps')))),
                  h('tbody', null, ...sortedModels.map((row) => h('tr', { key: row.model },
                    h('td', { className: 'lss-model' }, row.model),
                    h('td', { className: 'lss-num' }, formatTokens(row.billedIn)),
                    h('td', { className: 'lss-num' }, formatTokens(row.out)),
                    h('td', { className: 'lss-hit-cell' }, cacheHitBar(row.cacheHit)),
                    h('td', { className: 'lss-num' }, String(row.requests)),
                    h('td', { className: 'lss-num' }, String(row.steps))))))) : null,
            ] : null));
      }

      /** Read a ConfigForm snapshot without ever throwing. */
      function readSnapshot(source) {
        if (source === undefined || source === null) return undefined;
        try {
          if (typeof source.getSnapshot === 'function') return source.getSnapshot();
          return source.state;
        } catch {
          return undefined;
        }
      }

      /** Normalize `props.formSource` (reactive wrapper) or `props.form` (direct form) into one seam. */
      function resolveSettingsSource(props) {
        const fs = props?.formSource;
        const form = props?.form;
        const hasFs = fs !== undefined && fs !== null && typeof fs.mutate === 'function';
        const hasForm = form !== undefined && form !== null && typeof form.mutate === 'function';
        if (hasFs && (typeof fs.hasSource !== 'function' || fs.hasSource() || !hasForm)) {
          return fs;
        }
        if (hasForm) {
          return {
            getSnapshot: () => readSnapshot(form),
            subscribe: typeof form.subscribe === 'function' ? (listener) => form.subscribe(listener) : () => () => {},
            mutate: (ops, revision) => form.mutate(ops, revision),
          };
        }
        return hasFs ? fs : undefined;
      }

      /** Mutate a single top-level config key with one conflict retry. */
      async function mutateWithRetry(source, key, value, revision) {
        const ops = [{ op: 'set', path: [key], value }];
        let ok = await source.mutate(ops, revision);
        if (ok === false) {
          const fresh = readSnapshot(source);
          ok = await source.mutate(ops, fresh?.revision);
        }
        return ok !== false;
      }

      /** Resolve the layout service when available on ctx. */
      function getLayoutService(ctx) {
        try {
          return typeof ctx?.get === 'function' ? ctx.get('layout') : ctx?.layout;
        } catch {
          return undefined;
        }
      }

      /** Compact Plugin Detail settings panel (`plugins.bundle.config`). */
      function LlmStatsSettingsPanel(props) {
        const rawT = typeof props?.t === 'function' ? props.t : bindLocale(props?.ctx);
        const t = (key, params) => {
          try {
            return rawT(key, params);
          } catch {
            return zh[key] ?? key;
          }
        };
        const source = React.useMemo(
          () => resolveSettingsSource(props),
          [props?.form, props?.formSource],
        );
        const [snapshot, setSnapshot] = React.useState(() => readSnapshot(source));
        const [savingKey, setSavingKey] = React.useState('');
        const [feedback, setFeedback] = React.useState({ tone: '', text: '' });
        const [retentionError, setRetentionError] = React.useState('');

        React.useEffect(() => {
          setSnapshot(readSnapshot(source));
        }, [source]);

        React.useEffect(() => {
          if (source === undefined || typeof source.subscribe !== 'function') return undefined;
          let off;
          try {
            off = source.subscribe(() => setSnapshot(readSnapshot(source)));
          } catch {
            off = undefined;
          }
          return () => {
            if (typeof off === 'function') {
              try { off(); } catch { /* contained */ }
            }
          };
        }, [source]);

        const value = snapshot?.value ?? {};
        const showInSidebar = value.showInSidebar !== false;
        const mode = value.mode === 'off' ? 'off' : 'on';
        const retentionDays = typeof value.retentionDays === 'number' && Number.isSafeInteger(value.retentionDays)
          ? value.retentionDays
          : DEFAULT_RETENTION_DAYS;
        const [retentionDraft, setRetentionDraft] = React.useState(() => String(retentionDays));
        React.useEffect(() => {
          setRetentionDraft(String(retentionDays));
        }, [retentionDays]);

        const hasLiveSource = source !== undefined && (typeof source.hasSource !== 'function' || source.hasSource());
        const snapStatus = snapshot?.status;
        const loadFailed = snapStatus === 'error';
        const controlsDisabled = !hasLiveSource || loadFailed || savingKey !== '';

        const applyChange = React.useCallback(async (key, nextValue) => {
          if (!hasLiveSource || source === undefined) return;
          setSavingKey(key);
          setFeedback({ tone: 'pending', text: t('settingsSaving') });
          try {
            const latest = readSnapshot(source) ?? snapshot;
            const ok = await mutateWithRetry(source, key, nextValue, latest?.revision);
            setSnapshot(readSnapshot(source));
            if (!ok) {
              setFeedback({ tone: 'error', text: t('settingsConflict') });
              return;
            }
            setFeedback({ tone: 'ok', text: t('settingsSaved') });
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            setFeedback({ tone: 'error', text: `${t('settingsFailed')}${msg}` });
          } finally {
            setSavingKey('');
          }
        }, [hasLiveSource, source, snapshot]);

        const submitRetention = React.useCallback(() => {
          const trimmed = String(retentionDraft ?? '').trim();
          const parsed = Number(trimmed);
          if (trimmed === '' || !Number.isSafeInteger(parsed) || parsed < MIN_RETENTION_DAYS) {
            setRetentionError(t('settingsRetentionInvalid'));
            return;
          }
          setRetentionError('');
          void applyChange('retentionDays', parsed);
        }, [retentionDraft, applyChange]);

        const layout = getLayoutService(props?.ctx);
        const canOpenPanel = typeof layout?.selectPanel === 'function';

        return h('div', { className: 'lss-settings' },
          h('div', { className: 'lss-settings-head' },
            h('div', { className: 'lss-settings-title' }, t('settingsTitle')),
            h('p', { className: 'lss-settings-desc' }, t('settingsDesc'))),
          !hasLiveSource ? h('div', { className: 'lss-settings-notice', role: 'status' }, t('settingsUnavailable')) : null,
          hasLiveSource && loadFailed ? h('div', { className: 'lss-settings-notice lss-settings-notice-error', role: 'alert' }, t('settingsLoadError')) : null,
          h('div', { className: 'lss-settings-list' },
            h('div', { className: 'lss-settings-row' },
              h('div', { className: 'lss-settings-meta' },
                h('div', { className: 'lss-settings-label' }, t('settingsSidebarLabel')),
                h('div', { className: 'lss-settings-hint' }, t('settingsSidebarDesc'))),
              h('button', {
                type: 'button',
                role: 'switch',
                'aria-checked': showInSidebar ? 'true' : 'false',
                'aria-label': t('settingsSidebarLabel'),
                className: showInSidebar ? 'lss-switch lss-switch-on' : 'lss-switch',
                disabled: controlsDisabled,
                onClick: () => void applyChange('showInSidebar', !showInSidebar),
              }, h('span', { className: 'lss-switch-thumb' }))),
            h('div', { className: 'lss-settings-row' },
              h('div', { className: 'lss-settings-meta' },
                h('div', { className: 'lss-settings-label' }, t('settingsModeLabel')),
                h('div', { className: 'lss-settings-hint' }, t('settingsModeDesc'))),
              h('button', {
                type: 'button',
                role: 'switch',
                'aria-checked': mode === 'on' ? 'true' : 'false',
                'aria-label': t('settingsModeLabel'),
                className: mode === 'on' ? 'lss-switch lss-switch-on' : 'lss-switch',
                disabled: controlsDisabled,
                onClick: () => void applyChange('mode', mode === 'on' ? 'off' : 'on'),
              }, h('span', { className: 'lss-switch-thumb' }))),
            h('div', { className: 'lss-settings-row lss-settings-row-stack' },
              h('div', { className: 'lss-settings-meta' },
                h('div', { className: 'lss-settings-label' }, t('settingsRetentionLabel')),
                h('div', { className: 'lss-settings-hint' }, t('settingsRetentionDesc'))),
              h('div', { className: 'lss-settings-inline' },
                h('input', {
                  type: 'number',
                  min: MIN_RETENTION_DAYS,
                  step: 1,
                  value: retentionDraft,
                  'aria-label': t('settingsRetentionLabel'),
                  className: retentionError ? 'lss-settings-input lss-settings-input-invalid' : 'lss-settings-input',
                  disabled: controlsDisabled,
                  onChange: (event) => {
                    setRetentionDraft(event?.target?.value ?? '');
                    if (retentionError) setRetentionError('');
                  },
                }),
                h('span', { className: 'lss-settings-unit' }, t('settingsRetentionUnit')),
                h('button', {
                  type: 'button',
                  className: 'lss-settings-btn',
                  disabled: controlsDisabled,
                  onClick: submitRetention,
                }, t('settingsApply'))),
              retentionError ? h('div', { className: 'lss-settings-field-error', role: 'alert' }, retentionError) : null)),
          h('div', { className: 'lss-settings-foot' },
            feedback.text ? h('span', {
              className: feedback.tone === 'error'
                ? 'lss-settings-feedback lss-settings-feedback-error'
                : feedback.tone === 'ok'
                  ? 'lss-settings-feedback lss-settings-feedback-ok'
                  : 'lss-settings-feedback',
              role: feedback.tone === 'error' ? 'alert' : 'status',
            }, feedback.text) : h('span', { className: 'lss-settings-feedback' }, ''),
            canOpenPanel ? h('button', {
              type: 'button',
              className: 'lss-settings-btn lss-settings-btn-link',
              onClick: () => layout.selectPanel(PANEL_ID),
            }, t('settingsOpenPanel')) : null));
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
.lss-sort-hint{font-weight:400;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.lss-th-sortable{cursor:pointer;user-select:none}
.lss-th-sortable:hover{color:var(--dsw-alias-label-primary)}
.lss-th-sorted{color:var(--dsw-alias-brand-primary)}
.lss-sort-arrow{font-size:10px;margin-left:2px}
.lss-chart-wrap{position:relative}
.lss-trend{display:block;width:100%;height:auto}
.lss-gridline{stroke:color-mix(in srgb,var(--dsw-alias-label-tertiary) 18%,transparent);stroke-width:1}
.lss-axisline{stroke:color-mix(in srgb,var(--dsw-alias-label-secondary) 35%,transparent);stroke-width:1}
.lss-tick{fill:var(--dsw-alias-label-tertiary);font-size:11px;font-variant-numeric:tabular-nums}
.lss-line{fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lss-line-in{stroke:#4D6BFE}
.lss-line-out{stroke:#16A34A}
.lss-crosshair{stroke:color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent);stroke-width:1;stroke-dasharray:3 3}
.lss-dot{stroke:var(--dsw-alias-bg-layer-1);stroke-width:1.5}
.lss-dot-in{fill:#4D6BFE}
.lss-dot-out{fill:#16A34A}
.lss-tooltip{position:absolute;top:8px;transform:translateX(-50%);pointer-events:none;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 92%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-border-l3) 70%,transparent);border-radius:var(--dsw-radius-md);padding:8px 10px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:nowrap;box-shadow:0 4px 16px color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent)}
.lss-tooltip-date{font-weight:600;margin-bottom:4px;color:var(--dsw-alias-label-primary)}
.lss-tooltip-row{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.lss-legend{display:flex;flex-wrap:wrap;gap:14px;margin-top:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.lss-legend-item{display:flex;align-items:center;gap:6px}
.lss-dot-legend{width:10px;height:10px;border-radius:50%;flex:none}
.lss-dot-legend-in{background:#4D6BFE}
.lss-dot-legend-out{background:#16A34A}
.lss-dot-legend-area{background:rgba(77,107,254,0.25)}
.lss-empty-inline{padding:24px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary);border:1px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md)}
.lss-donut-wrap{display:flex;align-items:center;gap:24px;flex-wrap:wrap}
.lss-donut{width:200px;height:200px;flex:none}
.lss-slice{stroke:var(--dsw-alias-bg-layer-1);stroke-width:2;cursor:default;transition:opacity 120ms ease}
.lss-slice-active{opacity:1}
.lss-slice-dim{opacity:0.35}
.lss-donut-total{fill:var(--dsw-alias-label-primary);font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}
.lss-donut-label{fill:var(--dsw-alias-label-tertiary);font-size:11px}
.lss-donut-legend{list-style:none;display:flex;flex-direction:column;gap:8px;margin:0;padding:0;min-width:220px;flex:1 1 220px}
.lss-donut-legend-item{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);padding:2px 6px;border-radius:var(--dsw-radius-sm,var(--dsw-radius-md));cursor:default}
.lss-donut-legend-item:hover,.lss-donut-legend-item-active{background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 10%,transparent)}
.lss-donut-legend-name{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.lss-donut-legend-share{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.lss-swatch{width:10px;height:10px;border-radius:3px;flex:none}
.lss-hit{display:flex;align-items:center;gap:8px;justify-content:flex-end}
.lss-hit-track{width:72px;height:8px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;flex:none}
.lss-hit-fill{display:block;height:100%;border-radius:4px}
.lss-hit-high .lss-hit-fill{background:#16A34A}
.lss-hit-mid .lss-hit-fill{background:#F59E0B}
.lss-hit-low .lss-hit-fill{background:#EF4444}
.lss-hit-value{font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);min-width:34px;text-align:right}
.lss-hit-none{color:var(--dsw-alias-label-tertiary)}
.lss-hit-cell{min-width:120px}
.lss-table{width:100%;border-collapse:collapse;font-size:13px}
.lss-table th{text-align:left;font-size:11px;font-weight:500;color:var(--dsw-alias-label-tertiary);padding:4px 8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lss-table td{padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l2, transparent);color:var(--dsw-alias-label-primary)}
.lss-table tr:last-child td{border-bottom:none}
.lss-num{text-align:right;font-variant-numeric:tabular-nums}
.lss-model{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;overflow-wrap:anywhere}
/* Categorical palette, light baseline: eight .lss-pal-N classes each pin
   a literal hex --lss-pal. Chart ink never reads host tokens: one desktop
   shell ships a near-black light-branch brand token, which turned every
   var()-driven chart color black (the 0.10.5 lesson). Consumers read the
   custom property so SVG stays out of presentation attributes (Chromium
   does not resolve var() there). NOTE: no backticks in this stylesheet —
   PANEL_CSS is a template literal, a stray backtick closes it and breaks
   the whole artifact (the 0.10.1-0.10.2 shipped-broken lesson). */
.lss-pal-0{--lss-pal:#4D6BFE}
.lss-pal-1{--lss-pal:#16A34A}
.lss-pal-2{--lss-pal:#F59E0B}
.lss-pal-3{--lss-pal:#EF4444}
.lss-pal-4{--lss-pal:#8B5CF6}
.lss-pal-5{--lss-pal:#0EA5E9}
.lss-pal-6{--lss-pal:#EC4899}
.lss-pal-7{--lss-pal:#14B8A6}
.lss-slice{fill:var(--lss-pal)}
.lss-swatch{background:var(--lss-pal)}
/* Trend area gradient stops must live in CSS as literal rgba: SVG
   stop-color attributes cannot resolve var()/color-mix() and fall back to
   black, and a host token would re-import the near-black risk. */
.lss-area-stop-top{stop-color:rgba(77,107,254,0.25)}
.lss-area-stop-bottom{stop-color:rgba(77,107,254,0)}
/* Dark brightening layer. The host toggles data-ds-dark-theme on <body>
   (boot-theme.ts). Surfaces mix with host background tokens as before,
   but every chart ink override below is a literal brightened hex — same
   decoupling as the light palette, no host token, no color-mix. Light
   theme chrome stays untouched. */
body[data-ds-dark-theme] .lss-panel{background:color-mix(in srgb,var(--dsw-static-deepseek-450) 4%,var(--dsw-alias-bg-layer-base,transparent))}
body[data-ds-dark-theme] .lss-topbar{background:color-mix(in srgb,var(--dsw-static-deepseek-450) 3%,var(--dsw-alias-bg-layer-1))}
body[data-ds-dark-theme] .lss-card{background:color-mix(in srgb,var(--dsw-static-deepseek-450) 6%,var(--dsw-alias-bg-layer-1));border-color:color-mix(in srgb,var(--dsw-static-deepseek-450) 22%,transparent)}
body[data-ds-dark-theme] .lss-note{background:color-mix(in srgb,var(--dsw-static-deepseek-450) 6%,var(--dsw-alias-bg-layer-1))}
body[data-ds-dark-theme] .lss-refresh{background:color-mix(in srgb,var(--dsw-static-deepseek-450) 8%,var(--dsw-alias-bg-layer-2))}
body[data-ds-dark-theme] .lss-gridline{stroke:color-mix(in srgb,var(--dsw-alias-label-tertiary) 28%,transparent)}
body[data-ds-dark-theme] .lss-axisline{stroke:color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent)}
body[data-ds-dark-theme] .lss-line-in{stroke:#7C93FF}
body[data-ds-dark-theme] .lss-line-out{stroke:#34D399}
body[data-ds-dark-theme] .lss-dot-in{fill:#7C93FF}
body[data-ds-dark-theme] .lss-dot-out{fill:#34D399}
body[data-ds-dark-theme] .lss-dot-legend-in{background:#7C93FF}
body[data-ds-dark-theme] .lss-dot-legend-out{background:#34D399}
body[data-ds-dark-theme] .lss-dot-legend-area{background:rgba(124,147,255,0.30)}
body[data-ds-dark-theme] .lss-area-stop-top{stop-color:rgba(124,147,255,0.30)}
body[data-ds-dark-theme] .lss-slice{stroke:#141726}
body[data-ds-dark-theme] .lss-pal-0{--lss-pal:#7C93FF}
body[data-ds-dark-theme] .lss-pal-1{--lss-pal:#34D399}
body[data-ds-dark-theme] .lss-pal-2{--lss-pal:#FBBF24}
body[data-ds-dark-theme] .lss-pal-3{--lss-pal:#F87171}
body[data-ds-dark-theme] .lss-pal-4{--lss-pal:#A78BFA}
body[data-ds-dark-theme] .lss-pal-5{--lss-pal:#38BDF8}
body[data-ds-dark-theme] .lss-pal-6{--lss-pal:#F472B6}
body[data-ds-dark-theme] .lss-pal-7{--lss-pal:#2DD4BF}
body[data-ds-dark-theme] .lss-hit-high .lss-hit-fill{background:#34D399}
body[data-ds-dark-theme] .lss-hit-mid .lss-hit-fill{background:#FBBF24}
body[data-ds-dark-theme] .lss-hit-low .lss-hit-fill{background:#F87171}
body[data-ds-dark-theme] .lss-hit-track{background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 22%,transparent)}
/* Plugin Detail settings panel (plugins.bundle.config): compact, no nested
   scroll, no horizontal overflow at 450-636px width. Uses host tokens only. */
.lss-settings{box-sizing:border-box;width:100%;max-width:100%;min-width:0;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.5;overflow:visible}
.lss-settings *{box-sizing:border-box;min-width:0}
.lss-settings-head{display:flex;flex-direction:column;gap:2px}
.lss-settings-title{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.lss-settings-desc{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.lss-settings-notice{padding:8px 12px;border-radius:var(--dsw-radius-md);font-size:12px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);overflow-wrap:anywhere}
.lss-settings-notice-error{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 30%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1))}
.lss-settings-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.lss-settings-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lss-settings-row:last-child{border-bottom:none}
.lss-settings-row-stack{flex-wrap:wrap;align-items:flex-start}
.lss-settings-meta{display:flex;flex-direction:column;gap:2px;flex:1 1 220px}
.lss-settings-label{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}
.lss-settings-hint{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.lss-switch{position:relative;flex:none;width:36px;height:20px;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);cursor:pointer;transition:background-color 120ms ease,border-color 120ms ease}
.lss-switch:disabled{opacity:0.5;cursor:not-allowed}
.lss-switch:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.lss-switch-on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.lss-switch-thumb{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 1px 2px rgba(0,0,0,0.18);transition:transform 120ms ease}
.lss-switch-on .lss-switch-thumb{transform:translateX(16px)}
.lss-settings-inline{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lss-settings-input{width:84px;height:30px;padding:0 8px;font:inherit;font-size:13px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-base,transparent);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md)}
.lss-settings-input:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:1px}
.lss-settings-input:disabled{opacity:0.5;cursor:not-allowed}
.lss-settings-input-invalid{border-color:var(--dsw-alias-state-error-primary)}
.lss-settings-unit{font-size:12px;color:var(--dsw-alias-label-secondary)}
.lss-settings-btn{min-height:30px;padding:0 12px;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);cursor:pointer;white-space:nowrap}
.lss-settings-btn:hover:not(:disabled){border-color:var(--dsw-alias-border-l4)}
.lss-settings-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.lss-settings-btn:disabled{opacity:0.5;cursor:not-allowed}
.lss-settings-field-error{width:100%;font-size:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.lss-settings-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;min-height:30px}
.lss-settings-feedback{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.lss-settings-feedback-ok{color:var(--dsw-alias-state-success-primary,var(--dsw-alias-label-secondary))}
.lss-settings-feedback-error{color:var(--dsw-alias-state-error-primary)}
body[data-ds-dark-theme] .lss-settings-list{background:color-mix(in srgb,var(--dsw-static-deepseek-450) 6%,var(--dsw-alias-bg-layer-1));border-color:color-mix(in srgb,var(--dsw-static-deepseek-450) 22%,transparent)}
body[data-ds-dark-theme] .lss-settings-btn{background:color-mix(in srgb,var(--dsw-static-deepseek-450) 8%,var(--dsw-alias-bg-layer-2))}
body[data-ds-dark-theme] .lss-switch-thumb{background:#FFFFFF}
body[data-ds-dark-theme] .lss-switch-on .lss-switch-thumb{background:var(--dsw-alias-bg-base,#18191c)}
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
        // Lazy `configForms` binding: never add `configForms` to hard `inject`
        // so older hosts stay compatible.
        const formListeners = new Set();
        let formSource;
        let formUpstreamOff;
        const notifyFormListeners = () => {
          for (const listener of formListeners) {
            try { listener(); } catch { /* one bad listener must not break the rest */ }
          }
        };
        const setFormSource = (next) => {
          if (typeof formUpstreamOff === 'function') {
            try { formUpstreamOff(); } catch { /* contained */ }
            formUpstreamOff = undefined;
          }
          formSource = next;
          if (typeof formSource?.subscribe === 'function') {
            try {
              formUpstreamOff = formSource.subscribe(notifyFormListeners);
            } catch {
              formUpstreamOff = undefined;
            }
          }
          notifyFormListeners();
        };
        const readForm = (forms) => {
          try {
            return typeof forms?.get === 'function' ? forms.get(CONFIG_ENTRY_ID) : undefined;
          } catch {
            return undefined;
          }
        };
        setFormSource(readForm(typeof ctx.get === 'function' ? ctx.get('configForms') : ctx.configForms));
        ctx.inject?.(['configForms'], (formsCtx) => {
          setFormSource(readForm(formsCtx?.configForms));
          return () => setFormSource(undefined);
        });
        ctx.effect(() => () => {
          if (typeof formUpstreamOff === 'function') {
            try { formUpstreamOff(); } catch { /* contained */ }
            formUpstreamOff = undefined;
          }
        }, 'llm-stats: configForms subscription');
        const formSourceFace = {
          hasSource: () => formSource !== undefined && formSource !== null && typeof formSource.mutate === 'function',
          getSnapshot: () => readSnapshot(formSource),
          subscribe: (listener) => {
            formListeners.add(listener);
            return () => { formListeners.delete(listener); };
          },
          mutate: (ops, revision) => {
            if (formSource === undefined || typeof formSource.mutate !== 'function') return Promise.resolve(false);
            return formSource.mutate(ops, revision);
          },
        };

        // `slots.inject` rather than a bare `register`: the slot owners
        // (ui-layout `main`, ui-sidebar `sidebar.panellist`, plugin-manager
        // `plugins.bundle.config`) declare their slots when they mount, which
        // can follow this activation.
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, () => h(LlmStatsPanel, { connection: ctx.connection, ctx })));
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: PACKAGE,
          locale: NS,
          inject: () => ({ formSource: formSourceFace, ctx }),
        }, LlmStatsSettingsPanel));

        // Reactive sidebar entry: fail open (visible) unless the live snapshot
        // explicitly sets `showInSidebar === false`.
        ctx.effect(() => {
          let dispose = null;
          const registerSidebar = () => {
            let inner;
            let outer;
            outer = ctx.slots.inject('sidebar.panellist', () => {
              inner = ctx.slots.register({
                name: 'sidebar.panellist',
                id: PANEL_ID,
                label: zh.panelTitle,
                order: PANEL_ORDER,
              }, PanelIcon);
              return inner;
            });
            return () => {
              for (const fn of [outer, inner]) {
                if (typeof fn === 'function') {
                  try { fn(); } catch { /* contained */ }
                }
              }
            };
          };
          const evaluate = () => {
            let want = true;
            try {
              const snap = readSnapshot(formSourceFace);
              if (snap !== undefined && snap !== null && snap.status !== 'loading' && snap.status !== 'error') {
                want = snap.value?.showInSidebar !== false;
              }
            } catch {
              want = true;
            }
            if (want && dispose === null) {
              dispose = registerSidebar();
            } else if (!want && dispose !== null) {
              dispose();
              dispose = null;
            }
          };
          evaluate();
          const unsubscribe = formSourceFace.subscribe(evaluate);
          return () => {
            if (typeof unsubscribe === 'function') unsubscribe();
            if (dispose !== null) {
              dispose();
              dispose = null;
            }
          };
        }, 'llm-stats: sidebar entry');
      }

      return { inject, apply };
    },
  });
})();
