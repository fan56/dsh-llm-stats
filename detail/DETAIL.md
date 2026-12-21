### Found it useful? [Give it a Star on GitHub](https://github.com/fan56/dsh-llm-stats/stargazers) · Follow the author on [Xiaohongshu](https://xhslink.cn/o/Qf1iWPJZiM)

![Example feature preview](preview.svg)

A persistent, whole-machine LLM usage ledger for dsh — `/llm-stats` reports tokens, cache hits, latency and throughput as a markdown table report, and the web/desktop sidebar adds usage charts.

## Highlights

- **One ledger for the whole machine.** Every dsh process that mounts the plugin — TUI, headless, bot — appends to its own shard of one shared ledger; concurrent processes never clobber each other.
- **A markdown report on any surface.** `/llm-stats day|week|month|3m|6m|12m`: tokens (four provider buckets), cache-hit percent, model/tool wall time, first-token latency, decode throughput, per-model rows and per-day activity bars.
- **Charts in the sidebar.** Web/desktop clients get an 「LLM usage」 page: input/output trend lines, a model-share donut, per-model cache-hit bars — theme-adaptive, loaded on open and manual refresh, never polls.
- **Backfill your history.** `/llm-stats backfill` imports past usage from the stored session logs, skips fork/subagent seed history, and resumes if aborted.
- **Private by design.** The ledger stores numbers, model ids and session ids — never prompts, tool names or results. Writes are best-effort and never break a session.
- **Self-maintaining.** Append-only shards, locked compaction, default 365-day retention, orphan sweep on startup.

## What a report looks like

| ⚡ Sessions | 💬 Turns | 📡 Requests | 👣 Steps |
| --- | --- | --- | --- |
| 132 | 196 | 2710 | 2742 |

| 📥 In | 🔥 Cache hit | 📤 Out | 🧮 Total |
| --- | --- | --- | --- |
| 141M | 93% | 2.5M | 144M |

⏱ Model 13h15m · 🔧 Tools 18h35m · 🚀 TTFT 4.5s · ⚡ 69.2 tok/s

The TUI renders the report as boxed tables; other surfaces show the raw markdown. The full report also carries a per-model table (top 8) and a per-day activity-bar table — long windows fold the bars into weeks.

## Install

Requires the dsh 0.3.0-rc.1+ closure. Install it into every profile whose usage you want counted.

```bash
dsh plugin add @aiwayds/dsh-llm-stats
```

Restart dsh after installing. Recording starts automatically (`mode` defaults to `on`); the first record lands after your first completed turn.

## Get started

| What | How |
|---|---|
| See a report | `/llm-stats week` (bare `/llm-stats` shows help) |
| Import past usage | `/llm-stats backfill` |
| Charts | web/desktop sidebar → 「LLM 用量」 / "LLM usage" |

Full documentation (config keys, ledger layout, retention and compaction, backfill internals, privacy notes): [docs/configuration.md](https://github.com/fan56/dsh-llm-stats/blob/main/docs/configuration.md)
