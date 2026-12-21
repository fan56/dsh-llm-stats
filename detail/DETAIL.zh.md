### 觉得有用？[去 GitHub 点个 Star](https://github.com/fan56/dsh-llm-stats/stargazers) · 关注作者的[小红书主页](https://xhslink.cn/o/Qf1iWPJZiM)

![功能预览](preview.zh.svg)

dsh 的持久化整机 LLM 用量账本 —— `/llm-stats` 以 markdown 表格报表输出 token、缓存命中、延迟与吞吐，web/desktop 侧栏还有用量图表。

## 亮点

- **整机一份账本。** 挂载了本插件的每个 dsh 进程——TUI、headless、bot——各自追加写入同一份账本的私有分片；并发进程互不践踏。
- **任意 surface 输出 markdown 报表。** `/llm-stats day|week|month|3m|6m|12m`：token（provider 四桶）、缓存命中百分比、模型/工具耗时、首 token 延迟、解码吞吐、逐模型行与逐日活动条。
- **侧栏图表。** web/desktop 客户端多一个「LLM 用量」页：输入/输出走势折线、模型占比环形图、模型表内的缓存命中条——深浅色自适应，打开与手动刷新时才读取，不轮询。
- **历史可回填。** `/llm-stats backfill` 从落盘会话日志导入历史用量，跳过 fork/subagent 的种子历史，中途打断可续跑。
- **隐私优先。** 账本只存数字、模型 id 和会话 id——没有 prompt、没有工具名、没有结果。写入尽力而为，绝不影响会话。
- **自维护。** Append-only 分片、锁保护下的 compaction、默认 365 天保留、启动时清扫遗留文件。

## 报表长这样

| ⚡ Sessions | 💬 Turns | 📡 Requests | 👣 Steps |
| --- | --- | --- | --- |
| 132 | 196 | 2710 | 2742 |

| 📥 In | 🔥 Cache hit | 📤 Out | 🧮 Total |
| --- | --- | --- | --- |
| 141M | 93% | 2.5M | 144M |

⏱ Model 13h15m · 🔧 Tools 18h35m · 🚀 TTFT 4.5s · ⚡ 69.2 tok/s

TUI 会把报表渲染成框线表格；其他 surface 显示原始 markdown。完整报表还有逐模型表（最多 8 行）和逐日活动条表——长档位的活动条会折叠为逐周条。

## 安装

要求 dsh 0.3.0-rc.1+ 闭包。想让哪些 profile 的用量计入，就装进哪些 profile。

```bash
dsh plugin add @aiwayds/dsh-llm-stats
```

装完重启 dsh。挂载即自动开始记账（`mode` 默认 `on`）；第一次完成的 turn 之后落下第一条记录。

## 开始用

| 想做什么 | 怎么做 |
|---|---|
| 看报表 | `/llm-stats week`（裸 `/llm-stats` 显示帮助） |
| 导入历史 | `/llm-stats backfill` |
| 看图表 | web/desktop 侧栏 → 「LLM 用量」 |

完整文档（配置键、账本布局、保留与 compaction、回填机制、隐私说明）：[docs/configuration.zh.md](https://github.com/fan56/dsh-llm-stats/blob/main/docs/configuration.zh.md)
