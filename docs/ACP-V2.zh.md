# ACP v2（Preview）支持

> [English](ACP-V2.md)

桥可以在同一条 stdio JSON-RPC transport 上说 **ACP v1 和 ACP v2（Preview）**。
CLI 默认先对该 agent 做一次 v2 探测，失败就回退到 v1；已安装的 v1 agent 不需要额外参数。

## 选择版本

```bash
# 自动（默认）：每个 agent 探测一次 v2，失败回退 v1
oc-acp-client -- <agent>

# 强制指定，跳过探测
oc-acp-client --acp-v2 -- <agent>
oc-acp-client --acp-v1 -- <agent>
```

对应的环境变量是 `OPENCODE_ACP_CLIENT_ACP_AUTO=1`、`OPENCODE_ACP_CLIENT_ACP_V2=1`、
`OPENCODE_ACP_CLIENT_ACP_V1=1`。已经运行的 service 使用它自己的环境；需要重启 service，或在启动
service 前设置变量，才能改变它的探测行为。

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

**不翻译**（每种变体只记一次日志）：

- `agent_message` / `agent_thought` upsert（流式 chunk 才是这里的权威）；
- `state_update` 只用于结束 turn，不进入 v1 翻译器；
- `notice`、`compaction_update`、`compaction_summary_chunk`、`subagent_update`、
  `session_message`、`session_message_chunk`、`terminal_update`、`terminal_output_chunk`、
  `plan_removed`、`replay_complete`。

background work、subagent、v2 terminal 所有权、`tool_call/cancel` / `terminal/cancel` 暂未暴露。
桥没有 v2 的 client filesystem/terminal 执行面，只宣告 form elicitation。

## 验证

单测：`tests/acp-v2.test.ts`、`tests/acp-v2-server.test.ts` 和最小
`tests/fake-acp-v2-agent.mjs`。

实现期间手动验证过：

- `claude-agent-acp`：v2 initialize、session/new、text prompt、tool prompt、session/set_config_option；
- `codex-acp`（设置 `CODEX_PATH`）：v2 initialize、session/new、text prompt。

`pnpm build` 后可复现真实 adapter 探测：

```bash
node scripts/e2e-acp-v2.mjs -- claude-agent-acp
CODEX_PATH="$(command -v codex)" node scripts/e2e-acp-v2.mjs -- <codex-acp command>
# 加 PROMPT=1 才会发送一条很小的 prompt
```

v1 套件仍是默认门控。v2 是 Preview，schema/API 仍可能变化。
