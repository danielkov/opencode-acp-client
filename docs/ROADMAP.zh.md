# Roadmap — 已知要做的、以及每件事现在到哪一步

> English: [ROADMAP.md](ROADMAP.md)

> 这一页的用途：把「我们知道自己欠什么」写下来，并且写清**为什么现在不做**。
> 每一条都带「现在是什么状态」和「动手前要重新确认的事实」——避免下次动手时再从零调研。
>
> 状态：**第 1 项已完成**（opencode desktop，2026-11-28）；第 2、3 项 **未开始**。

---

## 1. opencode desktop —— 已支持，只剩一个属于 desktop 自己的限制

**现状**：desktop 能对着桥正常对话，`scripts/e2e-desktop.mjs` 证明了这一点（15 项，含工具卡片、
agent 选择器、plan 面板、终端面板、审批对话框）。怎么跑一个桥见 [DESKTOP.zh.md](DESKTOP.zh.md)。

这一节原来提出的问题都有答案了：

| 问题 | 答案 |
|---|---|
| desktop 会从 HTTP 拿到状态目录吗？ | 不需要。隔离是按**桥**分的，不是按客户端：一个桥驱动一个 agent，它自己的状态布局本来就按 agent 分 |
| 必须实现哪些路由？ | 它真正解析的那些 —— `/api/project`、`/api/config`、`/api/session`、`/api/model`、`/api/agent`、`/api/health`、`/api/info`。**其中四个答得比 schema 要求的少**，每一个都在不同的地方把 desktop 弄崩；见 `318a5e7` |
| “添加 server”那张卡片还会卡在健康探测上吗？ | 不会；两个端点都有应答 |

★ **唯一在这里修不了的事。** 一个自己维护项目列表的客户端（desktop 就是），只会显示它被告知过的
项目，而被告知的途径是它自己的选择器。桥没法替它加 —— 那是 desktop 的模型，对任何 server 都一样，
不是这个桥引入的。它是 desktop 正常用法里的一步，不是需要文档绕着写的限制。

★ **给下一个客户端的提醒。** TUI 忽略的字段，desktop 会不加防护地读。一个“TUI 能渲染”的路由照样
能把 desktop 弄崩，所以新路由的验收标准不是“界面显示出来了”—— 要拿真实的 `opencode serve` 对照
（DESKTOP.zh.md 的「桥为 desktop 回答了哪些」）。


## 2. 实现 ACP v2

**现在是什么状态**：只实现 **ACP v1（stable，schema v1.25.0）**。
`docs/ACP-MATRIX.md` 逐条登记了我们宣告/实现了哪些 v1 方法。

**v2 已经发布**：

- 文档：<https://agentclientprotocol.com/protocol/v2/overview.md>（页面加 `.md` 取纯文本）
- **有一页专门的迁移指南**：<https://agentclientprotocol.com/protocol/v2/migration.md>
- schema release 的命名与 v1 不同：`schema-v2.0.0` 这个 URL **是 404**，
  动手时先按 `meta.json` 或 `llms.txt` 找到 v2 schema 的**真实**发布位置。

★ **已知的变化**（从 v2 overview 读到的，动手前以 migration 页为准）：

- `initialize` 之后多了**认证流程**（`auth/login`），走 Agent 的 method 或"启动并重连"的终端方式；
- 会话建立是 `session/new` **或 `session/resume`**（v1 里 `resume` 是 capability 门控的，
  v2 把它摆到了主流程上）；
- 新增/独立成页的有 **Session Delete**、**Slash Commands**、**Errors**。

**动手前要先答的问题：**

1. **我们宣告的是 v1，v2 是否要求同时支持两者？** 规范里有没有协商（version negotiation）？
2. v2 是否**移除**了我们依赖的东西？（v1 的 14 个 `session/update` 变体在 v2 里对应什么）
3. **opencode v2 的面（`/api/*`）不需要动**——它只是界面适配层，与 ACP 版本无关。
   所以这次改动的边界很清楚：**只动 `src/acp/**` 和翻译层**，但翻译层是"最核心的一个文件"。
4. v1 的 `docs/ACP-MATRIX.md` 是**逐条实测**得来的；v2 要重做一遍同样的实测，不要照抄结论。

**风险**：翻译层是单点，改它等于动所有渲染路径。按 AGENTS.md 铁律 6，**先对规范、再动手**；
按铁律 8，**每个变化都要在真 TUI 里按屏幕验收**。

---

## 3. ~~实现常驻桥进程~~ —— v0.4.0-alpha.0 已交付

**现状**：常驻 service 已经存在。`oc-acp-client -- <agent>` 把 TUI 接到后台 `service`（一个进程、每个 agent
一个桥、各自端口、登记在 `service.json`）；`service start|stop|status|restart` 与 `pair` 管理它；版本变更会
重启整棵树，service 装了进程级守卫，agent 崩溃不会带走它。运维说明见 [DAEMON.zh.md](DAEMON.zh.md)。

当初难在哪（保留下来，因为它解释了设计）：注册是**按 agent** 的（一条 ACP 连接对应一个 agent 程序）、
创建会话时用的 agent 命令是会话身份的一部分、目录按会话固定 —— 见 DAEMON.zh.md 的"What runs"与
SESSION-LIFECYCLE.zh.md。

## 4. 下一个版本：完善 web/desktop 的面

**这一节的规则**：TUI 完全支持；web UI 与 desktop 在"它们有、TUI 没有的那些面"实现**并**在它们自己的页面上
验收通过之前，一律是**实验性**。已测得的差距（2026-12-07 对已发布 OpenAPI 的审计，161 条路径）是
**89 条路由未被匹配**；下面按域列出有意义的那些，以及各自让用户缺什么。

| 组 | 缺失路由 | 用户代价 |
|---|---|---|
| `vcs` | status、diff、branch、base、init | v0.4.0-alpha.0 **已完成**（真 git）；剩下的是面板 UI 侧的打磨 |
| `file` | `fs/read/*` | v0.4.0-alpha.0 **已完成** |
| `credential` | list、get、update、remove、activate | 账号/设置页空白 |
| `plugin` | check、update、gui | 插件管理器不可用 |
| `websearch` | provider 列表 | 搜索设置空 |
| `project` | `{projectID}` get/update | 项目重命名/详情 |
| `integration` | `{id}` 与 `connect/*` 流程 | 账号连接 |
| `config` | `/api/config/shell` | shell 设置 |
| `pty` / `persistent-pty` / `session/{id}/terminal*` | 全部 | desktop 的终端标签 |
| `experimental/*` 实验面 | artifacts、automation、blob、client-mcp、generate、job、machine、media、push、space、voice、fs watch/write、skill file | 只有 lab/desktop/移动端功能用 |
| `permission/saved`、`pair`、`debug/*` | 全部 | 设置与诊断 |

**建议顺序**：先 credential/plugin/websearch/project/integration/config（设置页 —— 多数只需如实回答：空、
404 或声明状态），再 pty/terminal，最后 lab 面。每加一条路由都要配规范探针、单测、web 页面断言 ——
`fs/read` 与 `vcs` 已是这个规矩。

**不做**：重新实现 opencode 自己的产品功能（推送、共享空间、云会话）—— 那属于 agent/服务端，不属于本桥。

## 4. 跟踪 ACP 的远程 HTTP/WebSocket transport（RFD）

**是什么**：ACP 目前（v1 和 v2 Preview）**唯一正式的 transport 是 stdio**。远程 transport 仍然是
一个 **Active RFD**，不是协议功能：同一个 `/acp` endpoint 上的 Streamable HTTP（长连接 SSE）加
WebSocket upgrade、HTTP/2、cookie、`Acp-Connection-Id` / `Acp-Session-Id` headers。在 RFD 稳定前，
并不存在“只提供 HTTP 的 ACP agent”可以让这个桥去支持。

**为什么现在不做：**

1. **规范还没定。** RFD 仍是 Active，v2 Preview 明确不包含远程 transport，形状还会变；现在实现等于
   实现一个 draft。
2. **没有官方 agent 可验证。** RFD 的参考实现计划在 Goose，仍在进行中；现实中的 custom HTTP
   transport 互不兼容。本仓不宣称没有实测过的能力（`AGENTS.md` 非协商条款 1）。
3. **生命周期还没定。** 谁监听 `/acp`、`Acp-Connection-Id` / `Acp-Session-Id` 如何映射到 session、
   断线重连是否恢复、SSE 与 WebSocket 两种 profile 如何共存、认证/cookie 如何组合，都还没有定论。

**RFD 稳定后要先回答：**

1. transport 是否已经稳定？客户端必须支持哪些 profile（Streamable HTTP、WebSocket，还是两者）？
2. `/acp` 由用户的 agent 提供，还是由本桥提供？connection id / session id 如何分配和校验？
3. 断线重连是继续 session，还是新建？HTTP 下的 resume/replay 语义是什么？
4. session map 里的“可见 id ↔ agent id”如何映射到 HTTP identity model？
5. 与现实中已有的 custom transport 如何共存？

**参考**：

- [Streamable HTTP & WebSocket Transport RFD](https://agentclientprotocol.com/rfds/streamable-http-websocket-transport)
- [v2 Transports](https://agentclientprotocol.com/protocol/v2/transports)
- [ACP v2 Preview — 远程 transport 不在其中](https://agentclientprotocol.com/announcements/acp-v2-preview)

## 记录之外

这三件事**互不依赖**，可以按需要单独做。若以后有了更多待办，加在这一页而不是散落在各文档里
——`KNOWN-ISSUES.zh.md` 记的是**已经发生、还没修好**的问题，这一页记的是**还没开始**的功能。
