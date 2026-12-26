<div align="center">
  <img src="icon.svg" width="72" height="72" alt="dsh-llm-stats icon">

  # @aiwayds/dsh-llm-stats

  **A persistent, whole-machine LLM usage ledger for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — `/llm-stats` reports tokens, cache hits, latency and throughput as a markdown table report, and the web/desktop sidebar adds trend, model-share and cache-hit charts.**

  [![npm version](https://img.shields.io/npm/v/@aiwayds/dsh-llm-stats.svg?label=npm)](https://www.npmjs.com/package/@aiwayds/dsh-llm-stats)
  [![requires dsh](https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.1-2A7BFF.svg)](https://github.com/deepseek-ai/deepseek-harness)

  [English](README.md) | [简体中文](README.zh.md)
</div>

<div align="center">
  <h3>Found it useful? <a href="https://github.com/fan56/dsh-llm-stats/stargazers">Give it a Star on GitHub</a><br>Follow the author on <a href="https://xhslink.cn/o/Qf1iWPJZiM">Xiaohongshu</a></h3>
</div>

## Highlights

- **One ledger for the whole machine.** Every dsh process that mounts the plugin — TUI, headless, bot — appends to its own shard of one shared ledger. Concurrent processes never clobber each other, and `/llm-stats` sees all of it.
- **A markdown report on any surface.** `/llm-stats day|week|month|3m|6m|12m` folds tokens (four provider buckets), cache-hit percent, model/tool wall time, first-token latency and decode throughput into GFM tables with per-model rows and per-day activity bars.
- **Charts in the sidebar.** Web/desktop clients get an 「LLM usage」 page reading the same ledger: input/output trend lines, a model-share donut, per-model cache-hit bars — theme-adaptive, loaded on open and manual refresh, never polls.
- **Backfill your history.** `/llm-stats backfill` imports past usage from the stored session logs (zstd frames included), skips fork/subagent seed history so nothing counts twice, and resumes if you abort it.
- **Private by design.** The ledger stores numbers, model ids and session ids — never prompts, tool names or results. Writes are best-effort side-channel facts and never break a session.
- **Self-maintaining.** Append-only shards, a locked compaction that merges dead shards, default 365-day retention, and an orphan sweep on startup.

## What a report looks like

**📊 LLM stats · last 30 days (Aug 3 – Sep 1)**

| ⚡ Sessions | 💬 Turns | 📡 Requests | 👣 Steps |
| --- | --- | --- | --- |
| 132 | 196 | 2710 | 2742 |

| 📥 In | 🔥 Cache hit | 📤 Out | 🧮 Total |
| --- | --- | --- | --- |
| 141M | 93% | 2.5M | 144M |

⏱ Model 13h15m · 🔧 Tools 18h35m · 🚀 TTFT 4.5s · ⚡ 69.2 tok/s

**🤖 By model**

| Model | 📥 In | 📤 Out | 🔥 Cache | 📡 Req |
| --- | --- | --- | --- | --- |
| glm-5.3-flash | 46.8M | 930K | 90% | 1053 |
| deepseek-flash | 78.1M | 1.1M | 94% | 1304 |
| glm-5.3 | 14.6M | 369K | 93% | 301 |

+3 more models

**📈 Activity**

| 📅 Date | 📊 Tokens | 📈 |
| --- | --- | --- |
| Aug 28 | 168K | ▇ |
| Aug 31 | 4.6M | ▇▇▇▇▇▇▇▇▇▇▇▇▇▇ |
| Sep 1 | 8M | ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇ |

dsh-tui-pi detects the table separators and renders the report through its markdown component as boxed tables; other surfaces (such as headless runs) show the raw markdown as-is.

**Sidebar panel (web/desktop).** The 「LLM usage」 page reads the same ledger and renders it as charts: an input/output trend line chart with hover tooltip, a model-share donut with per-model legend, and cache-hit bars inside the model table (green ≥80%, yellow 50–79%, orange-red <50%). Every color derives from the host theme tokens and adapts to light/dark.

## Install

Requires the dsh **0.3.0-rc.1+** closure — the plugin peers on `@deepseek-ai/dsh-llm >=0.3.0-rc.1 <0.4.0`. Host closures below that are outside the tested range.

```bash
dsh plugin add @aiwayds/dsh-llm-stats
```

Then restart dsh. Install it into **every profile** whose usage you want counted (the ledger is machine-wide, but recording only happens where the plugin is mounted). The sidebar panel appears in web/desktop profiles.

## Get started

| What | How |
|---|---|
| Recording | Automatic once mounted — `mode` defaults to `on`; the first record lands after your first completed turn |
| See a report | `/llm-stats week` (bare `/llm-stats` shows help) |
| Import past usage | `/llm-stats backfill` |
| Charts | web/desktop sidebar → 「LLM 用量」 / "LLM usage" |

## More details

- **Configuration keys, full command reference, ledger layout, retention and compaction, backfill internals, sidebar panel data plane, privacy notes** — [English](docs/configuration.md) · [简体中文](docs/configuration.zh.md)
- **Known limitations** — steps whose process crashes before `step/end` are recovered by backfill; subagent sessions are recorded live only when their events bubble to the host listener (backfill catches the rest). Full list in the configuration doc.

<div align="center">
  <h3>Found it useful? <a href="https://github.com/fan56/dsh-llm-stats/stargazers">Give it a Star on GitHub</a><br>Follow the author on <a href="https://xhslink.cn/o/Qf1iWPJZiM">Xiaohongshu</a></h3>
</div>

---

Licensed under the [Apache 2.0-NC License](./LICENSE) (identifier: LicenseRef-Apache-2.0-NC; NC = No Claude, not Non-Commercial). Source-available, not OSI-approved open source. The license text comes from [try-works/apachenc](https://github.com/try-works/apachenc) with its optional automated-agent notice removed. Copyright 2026 fan56.
