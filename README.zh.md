<div align="center">
  <img src="icon.svg" width="72" height="72" alt="dsh-llm-stats icon">

  # @aiwayds/dsh-llm-stats

  **[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的持久化整机 LLM 用量账本 —— `/llm-stats` 以 markdown 表格报表输出 token、缓存命中、延迟与吞吐，web/desktop 侧栏还有走势、模型占比与缓存命中图表。**

  [![npm version](https://img.shields.io/npm/v/@aiwayds/dsh-llm-stats.svg?label=npm)](https://www.npmjs.com/package/@aiwayds/dsh-llm-stats)
  [![requires dsh](https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.1-2A7BFF.svg)](https://github.com/deepseek-ai/deepseek-harness)

  [English](README.md) | 简体中文
</div>

<div align="center">
  <h3>觉得有用？<a href="https://github.com/fan56/dsh-llm-stats/stargazers">去 GitHub 点个 Star</a><br>关注作者的<a href="https://xhslink.cn/o/Qf1iWPJZiM">小红书主页</a></h3>
</div>

## 亮点

- **整机一份账本。** 挂载了本插件的每个 dsh 进程——TUI、headless、bot——各自追加写入同一份账本的私有分片。并发进程互不践踏，`/llm-stats` 看到的是全部。
- **任意 surface 输出 markdown 报表。** `/llm-stats day|week|month|3m|6m|12m` 把 token（provider 四桶）、缓存命中百分比、模型/工具耗时、首 token 延迟、解码吞吐折进 GFM 表格，带逐模型行与逐日活动条。
- **侧栏图表。** web/desktop 客户端多一个「LLM 用量」页，读同一份账本：输入/输出走势折线、模型占比环形图、模型表内的缓存命中条——颜色全部来自宿主主题，深浅色自适应，打开与手动刷新时才读取，不轮询。
- **历史可回填。** `/llm-stats backfill` 从落盘会话日志导入历史用量（含 zstd 帧），跳过 fork/subagent 的种子历史绝不重复计数，中途打断可续跑。
- **隐私优先。** 账本只存数字、模型 id 和会话 id——没有 prompt、没有工具名、没有结果。写入是尽力而为的旁路事实，绝不影响会话。
- **自维护。** Append-only 分片、锁保护下的 compaction 合并死进程分片、默认 365 天保留、启动时清扫遗留文件。

## 报表长这样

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

dsh-tui-pi 会识别表格分隔行，把报表经 markdown 组件渲染成框线表格；其他 surface（如 headless）显示原始 markdown。

**侧栏面板（web/desktop）。** 「LLM 用量」页读同一份账本并渲染成图表：输入/输出走势折线（hover 显示分桶数值）、模型占比环形图（带各模型图例）、模型表内的缓存命中条（≥80% 绿、50–79% 黄、<50% 橙红）。颜色全部派生自宿主主题 token，深浅色自适应。

## 安装

要求 dsh **0.3.0-rc.1+** 闭包 —— 插件对 `@deepseek-ai/dsh-llm` 的 peer 范围是 `>=0.3.0-rc.1 <0.4.0`，更低版本不在测试范围内。

```bash
dsh plugin add @aiwayds/dsh-llm-stats
```

然后重启 dsh。想让哪些 profile 的用量计入，就把插件装进哪些 profile（账本整机一份，但只有挂载了插件的进程才会记账）。侧栏面板出现在 web/desktop profile 里。

## 开始用

| 想做什么 | 怎么做 |
|---|---|
| 记账 | 挂载即自动开始 —— `mode` 默认 `on`；第一次完成的 turn 之后落下第一条记录 |
| 看报表 | `/llm-stats week`（裸 `/llm-stats` 显示帮助） |
| 导入历史 | `/llm-stats backfill` |
| 看图表 | web/desktop 侧栏 → 「LLM 用量」 |

## 更多细节

- **配置键、命令全表、账本落盘布局、保留与 compaction、回填内部机制、侧栏面板数据面、隐私说明** —— [简体中文](docs/configuration.zh.md) · [English](docs/configuration.md)
- **已知局限** —— 进程在 `step/end` 前崩溃的步由 backfill 补回；子代理会话只有在事件冒泡到 host 监听时才实时记账（漏掉的由 backfill 兜底）。完整清单见配置文档。

<div align="center">
  <h3>觉得有用？<a href="https://github.com/fan56/dsh-llm-stats/stargazers">去 GitHub 点个 Star</a><br>关注作者的<a href="https://xhslink.cn/o/Qf1iWPJZiM">小红书主页</a></h3>
</div>

---

本项目基于 [Apache 2.0-NC 许可证](./LICENSE) 发布（标识：LicenseRef-Apache-2.0-NC；NC 指 No Claude，不是 Non-Commercial）。该许可证为 source-available 许可，不是 OSI 认可的开源许可证。许可证文本取自 [try-works/apachenc](https://github.com/try-works/apachenc)，仅删去了其中可选的自动化代理提示段。Copyright 2026 fan56。
