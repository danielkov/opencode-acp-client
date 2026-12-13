# ACP v2 (Preview) support

> [中文版](ACP-V2.zh.md)

The bridge can speak **ACP v1 and ACP v2 (Preview)** over the same stdio JSON-RPC transport.
By default the CLI probes the agent once for v2 and falls back to v1 if the probe fails; an
installed v1 agent therefore keeps working without a flag.

## Choosing the version

```bash
# automatic (default): probe v2 once per agent, fall back to v1
oc-acp-client -- <agent>

# force one version, skip the probe
oc-acp-client --acp-v2 -- <agent>
oc-acp-client --acp-v1 -- <agent>
```

The environment equivalents are `OPENCODE_ACP_CLIENT_ACP_AUTO=1`,
`OPENCODE_ACP_CLIENT_ACP_V2=1` and `OPENCODE_ACP_CLIENT_ACP_V1=1`. A service that is already running
was started with its own environment; restart it (or set the variable before starting it) to change
its probe behaviour.

## What is supported

- `initialize` version negotiation: asks for v2; an agent that answers v1 is treated as v1.
- v2 `session/new`, `session/list`, `session/resume`, `session/delete`.
- v2 `session/prompt`: the response acknowledges insertion; the prompt resolves on an idle
  `state_update` with a `stopReason`.
- v2 `session/cancel`.
- v2 permissions (`subject: tool_call|command`) and form elicitation, adapted to the existing
  permission/form handlers.
- v2 updates that the existing transcript translator understands:
  `agent_message_chunk`, `agent_thought_chunk`, `tool_call_update`, `tool_call_content_chunk`,
  `plan_update` (items/markdown), `session_info_update`, `config_option_update`,
  `available_commands_update`, `usage_update`.
- v2 `session/set_config_option` with the required `{type:'id', value}` envelope.

v2 updates that are **not** translated (they are logged once per variant):

- `agent_message` / `agent_thought` upserts (streaming chunks are authoritative here);
- `state_update` is consumed as the turn-completion signal, not sent to the v1 translator;
- `notice`, `compaction_update`, `compaction_summary_chunk`, `subagent_update`,
  `session_message`, `session_message_chunk`, `terminal_update`, `terminal_output_chunk`,
  `plan_removed`, `replay_complete`.

Background work, subagent sessions, v2 terminal ownership and `tool_call/cancel` /
`terminal/cancel` are not surfaced yet. The bridge has no v2 client filesystem/terminal execution
surface; it advertises only form elicitation.

## Verification

Unit coverage: `tests/acp-v2.test.ts`, `tests/acp-v2-server.test.ts`, and the minimal
`tests/fake-acp-v2-agent.mjs`.

Manual real-adapter probes used during the implementation:

- `claude-agent-acp` — v2 initialize, session/new, text prompt, tool prompt, session/set_config_option;
- `codex-acp` (with `CODEX_PATH`) — v2 initialize, session/new, text prompt.

Reproduce the real-adapter probe after `pnpm build`:

```bash
node scripts/e2e-acp-v2.mjs -- claude-agent-acp
CODEX_PATH="$(command -v codex)" node scripts/e2e-acp-v2.mjs -- <codex-acp command>
# add PROMPT=1 to send a tiny prompt
```

The v1 suite remains the default gate. v2 is a Preview and its schema/API can change.
