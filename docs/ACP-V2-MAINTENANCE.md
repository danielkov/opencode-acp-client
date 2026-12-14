# Maintaining the ACP v2 branch while v1 main moves

> [中文版](ACP-V2-MAINTENANCE.zh.md)

`feat/acp-v2` is a long-lived Preview branch. `main` will keep changing for v1. The rule is **merge
main into the v2 branch**, never the other way around, and never rebase the published branch.

## Sync procedure

```bash
git fetch origin main
git merge --no-edit origin/main
# if there are conflicts, resolve them in the v2 branch and rerun:
pnpm typecheck
npx vitest run tests/acp-v2.test.ts tests/acp-v2-server.test.ts tests/acp-v2-schema.test.ts
```

Or use the helper:

```bash
bash scripts/sync-v2-main.sh
SYNC_FULL=1 bash scripts/sync-v2-main.sh   # also runs the full v1 gate after merging
```

Do this after every meaningful v1 merge/release, not only when a conflict appears. Frequent small
merges keep the v2-only hunks recognizable.

## Conflict rules

- **Keep v1 bodies intact.** Add v2 branches at one choke point (`initialize`, `prompt`, `onUpdate`,
  `restoreInto`, `/cd`, rename) instead of copying a v1 function and editing the copy.
- **Put new v2-only code in `src/acp/v2.ts` or a new file.** Shared files should carry only the
  call site and a short `ACP v2` comment.
- **Do not reorder/reformat v1 code** in the same hunk. If v1 changes a function, re-read it and
  reinsert the small v2 branch rather than taking either side wholesale.
- **Tests are additive.** `tests/acp-v2*.test.ts`, `tests/fake-acp-v2-agent.mjs` and
  `tests/fake-acp-v2-proxy.mjs` should not change v1 fixtures. Shared `scripts/e2e-real-tui.sh`
  changes are limited to `ACP_V2`, `FAKE_AGENT` and v2-specific assertions.
- **Docs:** detailed v2 status belongs in `docs/ACP-V2*.md`. Shared `ACP-MATRIX`/`ROADMAP` only
  need their v2 row/section; keep those edits small. Resolve `CHANGELOG` conflicts by appending,
  not replacing released entries.
- **Default stays v1.** A merge must not introduce automatic v2 probing, and must not make a v1
  agent require `--acp-v2`.

## Hot spots

| File | What v2 added | Resolution |
|---|---|---|
| `src/acp/client.ts` | v2 connection selection, v2 `initialize`/`prompt`, `onUpdate` branches, v2 resume/set_title/cancel methods | keep v1 path and re-apply the `this.v2` guards |
| `src/server.ts` | v2 resume replay, `/cd` resume fallback, `session/set_title` | keep v1 `loadSession` path; v2 branch is the fallback |
| `src/acp/capabilities.ts` | `v2` / `setTitle` fields and `effectiveCapabilitiesV2` | v1 literals must stay `false` |
| `src/acp-replay.ts` | first v2 `tool_call_update` is a creation | generic replay rule; keep it before the switch |
| `src/acp/v2.ts` | all protocol/update/diff/terminal helpers | isolated; normal merge should be clean |
| `scripts/e2e-real-tui.sh` | `ACP_V2=1`, `FAKE_AGENT`, v2-aware restore assertion | resolve mechanically; v1 default must stay the v1 fixture |
| `docs/ROADMAP.md`, `docs/ACP-MATRIX.md` | v2 status rows/sections | prefer `docs/ACP-V2.md` for detail |

## Before declaring a sync good

- `pnpm typecheck`
- v2 unit/schema tests
- `ACP_V2=1` focused TUI subset (`MODES="plan todo subagent restore-tab cd" ...`)
- full `pnpm verify` for v1 when the merge touched shared ACP/translation/route code
- no release, tag, deploy or merge to `main` unless explicitly requested
