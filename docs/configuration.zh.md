# 配置与参考

@aiwayds/dsh-llm-stats 的技术参考：环境要求、全部配置键、完整命令面、报表结构、账本落盘布局、保留与 compaction、回填内部机制、侧栏面板数据面、隐私说明、卸载、已知局限与开发。事实与远端 `main` 分支一致（核实日期 2026-12-22）。

## 环境要求

- dsh 闭包 **0.3.0-rc.1+**：插件对 `@deepseek-ai/dsh-llm` 的 peer 范围是 `>=0.3.0-rc.1 <0.4.0`（两个 peer 都声明为 optional，npm 不会强制校验——闭包必须由宿主提供）。
- Node `^24.22.3 || >=26.13.1`（`package.json` 的 `engines`）。
- `@deepseek-ai/*` 只进 peerDependencies（devDependencies 仅供本地构建）。把第二份闭包打进 dsh profile 会破坏 cordis 服务同一性。仓库以 link 挂进 live profile 时，每次 install 后重跑 `node scripts/link-dsh-closure.mjs`（见「开发」）。

## 配置键

两个键，写在 patch 文件的 `config:` 段：

```yaml
- id: dsh-llm-stats
  config:
    mode: on              # off 停止记账；/llm-stats 与清理照常工作
    retentionDays: 365    # 超过该天数的记录在 compaction 时清除（最小 7）
```

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `mode` | `"on"` | `"off"` 停止记账：插件不再订阅 `session/event`，不写入任何新记录。`/llm-stats`（帮助与报表）、`/llm-stats backfill`、保留清理照常工作 |
| `retentionDays` | `365` | 超过该天数的记录在 compaction 时清除。必须是 ≥ 7 的整数，其他值在启动时报错 |

- 未知的键直接报错：`config: unknown key "..."`。
- 配置在插件启动时一次性校验并冻结——没有热加载、没有设置页。改值需要改 patch 配置并重启 dsh。

## 命令

| 命令 | 作用 |
| --- | --- |
| `/llm-stats` | 帮助：用法语法、当前配置（`mode … · retention … days`）、账本覆盖情况——`N steps recorded since <日期>`，或 `ledger empty — stats appear after your first completed turn` |
| `/llm-stats day\|week\|month\|3m\|6m\|12m` | 以现在为终点的滚动日历窗口输出报表（标注：today、last 7/30 days、last 3/6/12 months；窗口 1、7、30、90、180、365 天） |
| `/llm-stats d\|w\|m` | day / week / month 的短别名 |
| `/llm-stats backfill` | 从落盘会话日志导入历史用量（见「回填」） |
| 其他输入 | 报错并给出用法：`Unknown range "foo". Usage: /llm-stats [day|week|month|3m|6m|12m] (short: d|w|m)` |

窗口是滚动且按日历日对齐的：`week` = 最近 7 个本地日历日（含今天），起点是本地零点（用日历运算处理夏令时，不做毫秒直减）。

### 报表结构

- 表头 `📊 LLM stats · <档位>（<日期区间>）`，然后是 sessions/turns/requests/steps 表。
- token 表：**In** 是计费 prompt 侧输入（未缓存 + 缓存读 + 缓存写）；**Cache hit** = Σ 缓存读 ÷（未缓存 + 读 + 写），四舍五入到整数百分比；**Total** = In + Out。没有 provider usage 的步照样计入 Steps 与 Turns，只是不计入 Requests。
- 时间行：模型耗时、工具耗时、平均首 token 延迟、解码吞吐——窗口内有样本才显示对应项。
- 逐模型表**最多 8 行**，超出显示 `+N more models`，按「未缓存输入 + 输出」token 排序（缓存读/写不影响排序）。
- 活动条：每天一条，按最大桶缩放，最多 24 格 `▇`。窗口**超过 92 天**（6m、12m）时逐日条折叠为周一取齐的逐周条；`3m`（90 天）仍按日显示。
- 窗口内无活动时只输出一行：`📭 LLM stats · <档位>（<区间>）: no activity recorded.`

## 账本落盘布局

目录：`<dshHome>/llm-stats`，`dshHome` 按 `$DSH_HOME`（空/未设 → `~/.dsh`）解析，`~/` 会展开——与宿主 home 解析器同一优先级。

| 文件 | 用途 |
| --- | --- |
| `records.<boot-id>.jsonl` | 每个 dsh 进程一个 append-only 分片；进程活着绝不重写 |
| `baseline.jsonl` | compaction 时死进程分片并入这里 |
| `records.backfill.jsonl` | `/llm-stats backfill` 导入的记录 |
| `backfill.json` | 已处理会话的 done-ledger（重复执行很快） |
| `compact.lock/` | compaction 锁目录；锁超过 10 分钟视为过期可接管 |
| `.baseline.jsonl.tmp-<pid>` | baseline 重写的暂存文件；启动时发现写者 pid 已死就清扫 |

- 写入是普通追加、不 fsync——操作系统崩溃可能丢尾部。损坏或残缺的行在读取时跳过，不会致命。
- 分片空闲 48 小时即视为死进程所有，即使 pid 被复用。
- 0.5.1 起启动时还会清扫遗留的 `compact.lock.stale-*` 接管目录和写者 pid 已死的 `.baseline.jsonl.tmp-*` 暂存文件。

## 保留与 compaction

- 启动 60 秒后第一次 compaction，之后每 24 小时一轮（定时器 unref；失败静默，下一轮重试）。
- compaction 在锁保护下把死进程分片并入 `baseline.jsonl`，并清除超过 `retentionDays` 的过期记录。活着的分片自身的过期行原地保留——聚合时过滤，等它退出后由别的进程跑清理时再压缩。

## 回填

`/llm-stats backfill`：

- 扫描 `$DSH_HOME/sessions/` 下全部项目——优先 `session.v3.jsonl[.zstd]`，其下的旧版 `session.jsonl[.zstd]` 也认。
- 每个容器按拼接 zstd 帧解码（结构化帧跳扫；残缺的尾帧忽略，与宿主 committed-prefix 读语义一致）。
- 用与实时记账完全相同的折叠语义处理每个已提交的 step，追加到 `records.backfill.jsonl`。
- 跳过 fork/subagent 的种子历史：header `seedLength` 之前的行是父会话的工作，计入会重复。
- 保留策略同样生效：最后写入早于 `retentionDays` 窗口的会话整体跳过。
- done-ledger（`backfill.json`）跳过已处理会话，重复执行很快；中途可以打断（如 Ctrl-C），再次执行命令即续跑。
- 汇总输出：`Sessions scanned N · backfilled N · already known N · without qualifying steps N`、`Records added N`，被打断时附续跑提示。

## 侧栏面板（web/desktop）

- 侧栏入口「LLM 用量」/ "LLM usage"（导航序 80），由 classic-script 客户端产物挂载；文案经 Client locale 服务中英双语。
- 档位切换器提供六个档位。
- **用量走势** —— SVG 折线面积图：输入/输出两条线（主题 brand/success 色）+ 总计渐变面积，hover 竖参考线与悬浮框显示当日输入/输出/总量。
- **模型分布** —— SVG 环形图：按各模型计费输入占比切分（无计费输入时退化按输出），中心显示窗口总量，图例列出各模型占比，hover 高亮扇区。
- **每模型缓存命中** —— 模型表内嵌彩色进度条：≥80% 绿、50–79% 黄、<50% 橙红，无计费显示中性 `—`；点「缓存」列表头切换按命中率排序。
- 颜色派生自宿主主题 token（`--dsw-alias-*` + `color-mix`），带深色主题提亮层；数据仅在打开面板与手动刷新时读取，不轮询。
- 数据面：`/api/llm-stats/report`（`{ range }` → 数值型 totals/perModel/perDay，超 92 天按周折叠）与 `/api/llm-stats/ledger`（`{ steps, earliest }`）两条路由，经 connection 服务注册，读的是与 `/llm-stats` 同一份活账本。宿主没有 connection 服务时面板数据面静默跳过——斜杠命令不受影响。

## 隐私

- 账本只存数字、模型/provider id 和会话 id——没有 prompt、没有工具名、没有结果。一条记录（一行 JSONL）携带：schema 版本、会话 id、turn、step、时间戳、provider、模型、四个 token 桶、计时字段、工具计数。
- 一切都在本机的一个目录里（`<dshHome>/llm-stats/`）。插件核心不引入任何网络模块——记账、聚合、回填与面板数据面都是本地文件操作。
- 写入尽力而为：失败的行直接丢弃，绝不影响会话。

## 卸载

```sh
dsh plugin --profile <name> remove @aiwayds/dsh-llm-stats
```

宿主会自动收敛（bundles 条目移除、patch 层随包消失）。`~/.dsh/llm-stats/` 的账本有意保留——这是用量历史，重装后继续累计。彻底清除：先备份，再 `rm -rf ~/.dsh/llm-stats`。

## 已知局限

- 进程在 `step/end` 前崩溃的步实时记账不会记录；下一次 backfill 会从会话日志补回。
- 子代理子会话只有在其事件冒泡到 host 监听时才被实时计入；漏掉的由 backfill 兜底。

## 开发

```bash
npm install                          # devDependencies 解析 @deepseek-ai/* 类型闭包
node scripts/link-dsh-closure.mjs    # 把本地 @deepseek-ai/* 重新指向全局闭包（每次 install 后重跑）
npm run check                        # tsc --noEmit
npm test                             # 构建 + node --test（fold / aggregate / render / store / 插件接线 / 回填 / 面板 RPC / 客户端产物）
npm run smoke                        # 真实宿主启动冒烟
```
