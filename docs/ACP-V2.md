# ACP v2 (Preview) support

> [中文版](ACP-V2.zh.md)

The bridge can speak **ACP v1 (default) and ACP v2 (Preview)** over the same stdio JSON-RPC
transport. v2 is opt-in, so an installed TUI/service keeps its v1 behaviour.

## How to opt in

```bash
# one foreground bridge / TUI
oc-acp-client --acp-v2 -- <agent>

# or, for a service/foreground process you start yourself
OPENCODE_ACP_CLIENT_ACP_V2=1 oc-acp-client -- <agent>
```

`--acp-v2` sets `OPENCODE_ACP_CLIENT_ACP_V2=1` for the process. A service that is already running
was started with its own environment; set the variable on the service (or restart it with it) to
make its bridges ask for v2.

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
- v2 `session/set_title` when the agent advertises `capabilities.session.title` (the rename route
  asks the agent, then falls back to the local title if it refuses).
- v2 `subagent_update`: parent→child associations become the existing child SessionRecords and
  their updates/state drive the Subagent card, child transcript and Subagents tab.
- v2 agent-owned terminal output (`terminal_update` / `terminal_output_chunk`) is accumulated and
  attached to the tool call that references the terminal; `tool_call/cancel` and `terminal/cancel`
  are exposed on `AcpClient` (the UI does not trigger them independently yet).
- v2 `/cd`: when `session/load` is absent, the bridge asks `session/resume` for the new cwd; an
  agent that refuses the directory change keeps the old refusal.

v2 updates that are **not** translated (they are logged once per variant):

- `agent_message` / `agent_thought` upserts are supported (the new text suffix is emitted as a v1
  chunk); repeated or conflicting snapshots are ignored. Streaming chunks remain the normal path;
- `state_update` is consumed as the turn-completion signal, not sent to the v1 translator;
- `notice`, `compaction_update`, `compaction_summary_chunk`, `session_message`,
  `session_message_chunk`, `plan_removed`, `replay_complete`.

Background work is not surfaced; `tool_call/cancel` / `terminal/cancel` exist as client methods
but no UI gesture calls them yet. The bridge has no v2 client filesystem/terminal execution
surface; it advertises only form elicitation.

## Verification

Unit and bridge coverage: `tests/acp-v2.test.ts`, `tests/acp-v2-server.test.ts`,
`tests/acp-v2-schema.test.ts`, and `tests/fake-acp-v2-agent.mjs`.

The v1 TUI modes run against v2 through `scripts/e2e-acp-v2-tui.sh` (a test-only v2 proxy around
the v1 fixture, so the same screen assertions apply). Passing modes:

- `history`, `plan`, `todo`, `permission`, `form`, `cancel`, `restore-tab`, `restore-turn`,
  `rich-tools`, `variant`, `subagent`, `cd`, `patrol`, `standalone`, `service-restart`.

Real-adapter probes (token-spending):

- `claude-agent-acp`: v2 initialize, session/new, 3-turn conversation, tool prompt,
  set_config_option, and cross-process resume with replayed marker;
- `codex-acp` (`CODEX_PATH`): v2 initialize, session/new, 3-turn conversation, and cross-process
  resume with replayed marker.
- v2 `session/set_title` is covered by AcpClient and bridge tests; subagent and terminal mapping
  have unit coverage plus the real-TUI subagent mode.

```bash
# no prompt (no tokens)
node scripts/e2e-acp-v2.mjs -- claude-agent-acp
CODEX_PATH="$(command -v codex)" node scripts/e2e-acp-v2.mjs -- <codex-acp command>

# real 3-turn conversation
ACP_V2=1 node scripts/e2e-real-conversation.mjs -- <agent command>

# real resume + replay marker
node scripts/e2e-acp-v2-resume.mjs -- <agent command>

# the v2 TUI parity subset
OPENCODE_BIN="$(command -v opencode)" bash scripts/e2e-acp-v2-tui.sh
# MODES="plan todo restore-tab" ... for a focused run
```

Still not covered on a real screen: `multi-tab-resume` (the bridge now starts and both tabs replay,
but the tab-switch/loading assertions still race). Background work, auth and a UI for
per-tool/per-terminal cancel remain open. The v1 default gate remains green; these are v2 parity
gaps, not v1 changes.

v1 remains the default gate. v2 is a Preview and its schema/API can change; the branch is not
merged into `main` and no release is made from it.
