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


## 2. ACP v2 —— opt-in Preview 实现

**现在是什么状态**：v2（Preview）在实验分支 `feat/acp-v2` 上通过 `--acp-v2` 实现，**刻意不合并
main**，并保持 opt-in；默认连接仍是 v1。详细状态见 `docs/ACP-V2.zh.md`，翻译子集见
`docs/ACP-MATRIX.zh.md`。

**已实现**：版本协商；`session/new`、`list`、`resume`、`delete`；prompt 确认 + idle
`state_update` 完成；`session/cancel`；v2 权限与 form elicitation；v2
`session/set_config_option`；v2 message chunk/upsert、tool call、plan、session info/config/usage
update —— 全部归一化进现有 v1 翻译器。

**要算完整前仍未完成：**

- `subagent_update`/background 会话、agent-owned terminal 以及
  `tool_call/cancel`/`terminal/cancel`；
- `session/set_title`、auth、notice/compaction/session-message update；
- 完整真实 TUI 对等：v2 当前通过 `history`、`plan`、`todo`、`permission`、`form`、`cancel`、
  `restore-tab`、`restore-turn`、`rich-tools`、`variant`；`subagent`、`cd`、
  `multi-tab-resume`、`patrol` 和 standalone/service-restart 仍未覆盖；
- 真实 agent conversation/resume 尚未自动化（脚本消耗 token，不进默认门控）；两个参考 adapter
  现在都能通过 3 轮真实对话和带回放 marker 的跨进程 resume。

**风险**：v2 是 Preview，schema/API 可能变化；翻译层是所有渲染路径的交汇点，所以每个 v2 变更都
要按 schema 检查，并在真实 TUI 上验收，不能只靠 JSON 断言。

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

## 记录之外

这三件事**互不依赖**，可以按需要单独做。若以后有了更多待办，加在这一页而不是散落在各文档里
——`KNOWN-ISSUES.zh.md` 记的是**已经发生、还没修好**的问题，这一页记的是**还没开始**的功能。
