# ACP v2（Preview）支持

> [English](ACP-V2.md)

桥可以在同一条 stdio JSON-RPC transport 上说 **ACP v1（默认）和 ACP v2（Preview）**。
v2 是 opt-in，已安装的 TUI/service 默认行为不变。

## 如何启用

```bash
# 前台 bridge / TUI
oc-acp-client --acp-v2 -- <agent>

# 或自己启动 service/前台进程时
OPENCODE_ACP_CLIENT_ACP_V2=1 oc-acp-client -- <agent>
```

`--acp-v2` 会给当前进程设置 `OPENCODE_ACP_CLIENT_ACP_V2=1`。已经运行的 service 使用它自己的
环境；要让 service 里的 bridge 说 v2，需要在 service 的环境里设置并重启它。

## 已支持

- `initialize` 版本协商：请求 v2；agent 回答 v1 时按 v1 处理；
- v2 `session/new`、`session/list`、`session/resume`、`session/delete`；
- v2 `session/prompt`：响应只确认插入；prompt 在带 `stopReason` 的 idle `state_update` 时结束；
- v2 `session/cancel`；
- v2 权限（`subject: tool_call|command`）和 form elicitation，映射到现有 permission/form handler；
- 现有 transcript 翻译器认识的 v2 update：
  `agent_message_chunk`、`agent_thought_chunk`、`tool_call_update`、
  `tool_call_content_chunk`、`plan_update`（items/markdown）、`session_info_update`、
  `config_option_update`、`available_commands_update`、`usage_update`；
- v2 `session/set_config_option`，使用它要求的 `{type:'id', value}` envelope。
- v2 `session/set_title`（agent 宣告 `capabilities.session.title` 时）：重命名路由会先请求
  agent，被拒绝则保留本地标题。
- v2 `subagent_update`：parent→child 关联映射到现有 child SessionRecord，子会话 update/state
  驱动 Subagent card、子会话 transcript 和 Subagents tab。
- v2 agent-owned terminal 输出（`terminal_update` / `terminal_output_chunk`）会累计并挂到引用该
  terminal 的 tool call 上；`tool_call/cancel`、`terminal/cancel` 已作为 `AcpClient` 方法提供
  （UI 暂未单独触发）。
- v2 `/cd`：没有 `session/load` 时用 `session/resume` 请求新 cwd；agent 拒绝目录变更时保留原
  拒绝语义。

**不翻译**（每种变体只记一次日志）：

- `agent_message` / `agent_thought` upsert 已支持（只把新增 text 后缀作为 v1 chunk 发出；
  重复或冲突的快照忽略）。流式 chunk 仍是常规路径；
- `state_update` 只用于结束 turn，不进入 v1 翻译器；
- `notice`、`compaction_update`、`compaction_summary_chunk`、`session_message`、
  `session_message_chunk`、`plan_removed`、`replay_complete`。

background work 暂未呈现；`tool_call/cancel` / `terminal/cancel` 已有 client 方法，但 UI 还没有
单独触发手势。桥没有 v2 的 client filesystem/terminal 执行面，只宣告 form elicitation。

## 验证

单测/桥级：`tests/acp-v2.test.ts`、`tests/acp-v2-server.test.ts`、`tests/acp-v2-schema.test.ts`
和 `tests/fake-acp-v2-agent.mjs`。

`scripts/e2e-acp-v2-tui.sh` 通过一个 test-only v2 proxy 包住 v1 fixture，让同样的真实 TUI
断言跑在 v2 上。已通过的模式：

- `history`、`plan`、`todo`、`permission`、`form`、`cancel`、`restore-tab`、`restore-turn`、
  `rich-tools`、`variant`、`subagent`、`cd`、`patrol`、`standalone`、`service-restart`。

真实 adapter（消耗 token）：

- `claude-agent-acp`：v2 initialize、session/new、3 轮真实对话、tool prompt、
  set_config_option，以及跨进程 resume + 回放 marker；
- `codex-acp`（设置 `CODEX_PATH`）：v2 initialize、session/new、3 轮真实对话，以及跨进程
  resume + 回放 marker。
- v2 `session/set_title` 有 AcpClient 与桥级测试；subagent、terminal 映射有单测，并跑过真实
  TUI 的 subagent 模式。

```bash
# 不带 prompt，不花 token
node scripts/e2e-acp-v2.mjs -- claude-agent-acp
CODEX_PATH="$(command -v codex)" node scripts/e2e-acp-v2.mjs -- <codex-acp command>

# 真实 3 轮对话
ACP_V2=1 node scripts/e2e-real-conversation.mjs -- <agent command>

# 真实 resume + 回放 marker
node scripts/e2e-acp-v2-resume.mjs -- <agent command>

# v2 TUI 对等子集
OPENCODE_BIN="$(command -v opencode)" bash scripts/e2e-acp-v2-tui.sh
# MODES="plan todo restore-tab" ... 只跑部分
```

真实屏幕上仍未覆盖：`multi-tab-resume`（bridge 已能启动且两个 tab 都有回放，但 tab 切换/
loading 断言仍存在竞态）。background work、auth、per-tool/per-terminal cancel 的 UI 触发仍待补。
v1 默认门控仍全绿；这些是 v2 对等缺口，不是 v1 回归。

v1 仍是默认门控。v2 是 Preview，schema/API 仍可能变化；该分支不合并 `main`，也不从中发版。
