# Configuration and reference

Technical reference for @aiwayds/dsh-llm-stats: requirements, every config key, the full command surface, report anatomy, the ledger layout on disk, retention and compaction, backfill internals, the sidebar panel data plane, privacy notes, uninstall, known limitations and development. Facts match the remote `main` branch (verified 2026-12-22).

## Requirements

- dsh closure **0.3.0-rc.1+**: the plugin peers on `@deepseek-ai/dsh-llm >=0.3.0-rc.1 <0.4.0` (both peers are declared optional, so npm will not enforce the range — the host must provide the closure).
- Node `^24.22.3 || >=26.13.1` (`engines` in `package.json`).
- `@deepseek-ai/*` packages are peer dependencies only (devDependencies carry them for local builds). Bundling a second closure into a dsh profile breaks cordis service identity. When the repo is link-mounted into a live profile, run `node scripts/link-dsh-closure.mjs` after every install (see Development).

## Configuration keys

Two keys, set in the patch-file `config:` block:

```yaml
- id: dsh-llm-stats
  config:
    mode: on              # off stops recording; /llm-stats and cleanup keep working
    retentionDays: 365    # records older than this are dropped at compaction (min 7)
```

| Key | Default | Description |
| --- | --- | --- |
| `mode` | `"on"` | `"off"` stops recording: the plugin no longer subscribes to `session/event`, so nothing new is written. `/llm-stats` (help and reports), `/llm-stats backfill` and retention cleanup keep working |
| `retentionDays` | `365` | Records older than this many days are dropped at compaction. Must be an integer ≥ 7; other values error at startup |

- Unknown keys are rejected with `config: unknown key "..."`.
- The config is validated and frozen once at plugin startup — there is no hot reload and no settings page. Changing a value means editing the patch config and restarting dsh.

## Commands

| Command | What it does |
| --- | --- |
| `/llm-stats` | Help: usage grammar, the active config (`mode … · retention … days`), and ledger coverage — `N steps recorded since <date>`, or `ledger empty — stats appear after your first completed turn` |
| `/llm-stats day\|week\|month\|3m\|6m\|12m` | Report over a rolling calendar-day window ending now (labels: today, last 7 / 30 days, last 3 / 6 / 12 months; windows of 1, 7, 30, 90, 180, 365 days) |
| `/llm-stats d\|w\|m` | Shorthand for day / week / month |
| `/llm-stats backfill` | Import past usage from the stored session logs (see Backfill) |
| anything else | Error with the usage line, e.g. `Unknown range "foo". Usage: /llm-stats [day|week|month|3m|6m|12m] (short: d|w|m)` |

Windows are rolling and calendar-day aligned: `week` covers the last 7 local calendar days including today, starting at local midnight (DST-safe calendar arithmetic, not plain ms subtraction).

### Report anatomy

- Header `📊 LLM stats · <label> (<date range>)`, then a sessions/turns/requests/steps table.
- Token table: **In** is billed prompt-side input (uncached + cache read + cache write); **Cache hit** = Σ cache-read ÷ (uncached + read + write), rounded to integer percent; **Total** = In + Out. Steps without provider-reported usage still count as steps and turns, just not as requests.
- Time line: model wall time, tool wall time, average first-token latency, decode throughput — each shown only when the window has samples for it.
- Per-model table **capped at 8 rows** with a `+N more models` note, sorted by uncached input + output tokens (cache read/write do not affect the order).
- Activity bars: one bar per day, scaled to the max bucket, up to 24 `▇` cells. Windows **longer than 92 days** (6m, 12m) fold the per-day bars into Monday-aligned weekly bars; `3m` (90 days) stays daily.
- A window with no activity renders one line: `📭 LLM stats · <label> (<range>): no activity recorded.`

## The ledger on disk

Directory: `<dshHome>/llm-stats`, where `dshHome` resolves as `$DSH_HOME` (blank/unset → `~/.dsh`), with `~/` expanded — the same precedence as the harness home resolver.

| File | What it is |
| --- | --- |
| `records.<boot-id>.jsonl` | One append-only shard per dsh process; never rewritten while the process is alive |
| `baseline.jsonl` | Dead shards merged here during compaction |
| `records.backfill.jsonl` | Records imported by `/llm-stats backfill` |
| `backfill.json` | Done-ledger of already-processed sessions (keeps repeat runs fast) |
| `compact.lock/` | Compaction lock directory; a lock older than 10 minutes is taken over |
| `.baseline.jsonl.tmp-<pid>` | Baseline rewrite staging; swept at startup when the writer pid is dead |

- Writes are plain appends without fsync — an OS crash may lose the tail. Malformed or torn lines are skipped on read, never fatal.
- A shard is considered dead after 48 hours idle even if its pid was reused.
- Since 0.5.1, startup also sweeps orphaned `compact.lock.stale-*` takeover dirs and dead-pid `.baseline.jsonl.tmp-*` staging files.

## Retention and compaction

- First compaction 60 seconds after boot, then every 24 hours (timers are unref'd; failures are silent and retried next round).
- Compaction merges dead shards into `baseline.jsonl` under the lock and drops records older than `retentionDays`. A live shard's own expired lines are left in place — they are filtered at aggregation time and its shard is compacted by whichever process runs cleanup after it exits.

## Backfill

`/llm-stats backfill`:

- Scans `$DSH_HOME/sessions/` across all projects — `session.v3.jsonl[.zstd]` artifacts first, legacy `session.jsonl[.zstd]` below.
- Decodes each container as concatenated zstd frames (structural frame skip-scan; a torn final frame is ignored, matching the backend's committed-prefix semantics).
- Folds every committed step with the same fold semantics as live recording and appends to `records.backfill.jsonl`.
- Skips fork/subagent seed history: rows below the header's `seedLength` are the parent's work and would double count.
- Retention holds: sessions last written before the `retentionDays` cutoff are skipped whole.
- A done-ledger (`backfill.json`) skips known sessions so repeat runs are fast; runs can be aborted mid-run (e.g. Ctrl-C) and resumed by running the command again.
- Summary output: `Sessions scanned N · backfilled N · already known N · without qualifying steps N`, `Records added N`, plus a resume hint when aborted.

## Sidebar panel (web/desktop)

- Sidebar entry 「LLM 用量」 / "LLM usage" (nav order 80), backed by a classic-script client artifact; copy is bilingual (zh/en) through the Client locale service.
- Range switcher offers the six shipped ranges.
- **Trend** — SVG line/area chart: input and output series (theme brand/success colors) over a soft total gradient, hover crosshair with per-bucket in/out/total tooltip.
- **Model share** — SVG donut: slices by billed input per model (falls back to output when nothing was billed), center total, legend with per-model share, hover highlights the slice.
- **Per-model cache hit** — colored bars inside the model table: green ≥80%, yellow 50–79%, orange-red <50%, neutral `—` when nothing was billed; click the Cache column header to toggle sorting by hit rate.
- Colors derive from host theme tokens (`--dsw-alias-*` + `color-mix`) with a dark-theme brightening layer; data loads on open and manual refresh only — the panel never polls.
- Data plane: `/api/llm-stats/report` (`{ range }` → numeric totals/perModel/perDay, weekly fold past 92 days) and `/api/llm-stats/ledger` (`{ steps, earliest }`) routes, registered through the connection service and reading the same live store as `/llm-stats`. Hosts without a connection service skip the panel data plane silently — the slash command still works.

## Privacy

- The ledger stores only numbers, model/provider ids and session ids — never prompts, tool names, or results. One record (JSONL line) carries: schema version, session id, turn, step, timestamp, provider, model, four token buckets, timing fields, tool counts.
- Everything stays in the one machine-local directory (`<dshHome>/llm-stats/`). The plugin core imports no network modules — recording, aggregation, backfill and the panel data plane are local file operations.
- Writes are best-effort: a failed line is dropped and never surfaced into the session.

## Uninstall

```sh
dsh plugin --profile <name> remove @aiwayds/dsh-llm-stats
```

The host reconciles the profile automatically (bundles entry spliced, patch layer dropped). The ledger at `~/.dsh/llm-stats/` stays on purpose — it is the usage history and a reinstall continues it. Purge: back up, then `rm -rf ~/.dsh/llm-stats`.

## Known limitations

- A step whose process crashes before `step/end` is not recorded live; backfill recovers it from the session log on the next run.
- Subagent child sessions are recorded live only when their events bubble to the host listener; any that slip through are picked up by backfill.

## Development

```bash
npm install                          # devDependencies resolve the @deepseek-ai/* type closure
node scripts/link-dsh-closure.mjs    # re-point local @deepseek-ai/* at the global closure (rerun after every install)
npm run check                        # tsc --noEmit
npm test                             # build + node --test (fold / aggregate / render / store / plugin wiring / backfill / panel RPC / client artifact)
npm run smoke                        # real-host boot smoke
```
