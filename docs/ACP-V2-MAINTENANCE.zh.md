# 在 v1 main 持续前进时维护 ACP v2 分支

> [English](ACP-V2-MAINTENANCE.md)

`feat/acp-v2` 是长期存在的 Preview 分支。`main` 会持续完善 v1。规则是：**把 main 合进 v2 分支**，
不要反过来；不要 rebase 已发布的分支。

## 同步流程

```bash
git fetch origin main
git merge --no-edit origin/main
# 有冲突就在 v2 分支解决，然后重跑：
pnpm typecheck
npx vitest run tests/acp-v2.test.ts tests/acp-v2-server.test.ts tests/acp-v2-schema.test.ts
```

或使用脚本：

```bash
bash scripts/sync-v2-main.sh
SYNC_FULL=1 bash scripts/sync-v2-main.sh   # 合并后再跑完整 v1 门控
```

每次 v1 有意义的合并/发版后都同步，不要等到冲突出现才做。小步频繁合并能让 v2-only 的 hunk
保持可辨认。

## 冲突处理规则

- **保留 v1 函数体**：只在单一入口（`initialize`、`prompt`、`onUpdate`、`restoreInto`、`/cd`、
  rename）加 v2 分支，不要复制 v1 函数再改造副本。
- **v2 专属代码放 `src/acp/v2.ts` 或新文件**；共享文件只保留调用点和一行 `ACP v2` 注释。
- **不要顺手重排/格式化 v1 代码**。v1 改了函数就重新读，再把小的 v2 分支插回去，不要整段选一边。
- **测试只做加法**：`tests/acp-v2*.test.ts`、`tests/fake-acp-v2-agent.mjs`、
  `tests/fake-acp-v2-proxy.mjs` 不应改动 v1 fixture。共享 `scripts/e2e-real-tui.sh` 只改
  `ACP_V2`、`FAKE_AGENT` 和 v2 专属断言。
- **文档**：v2 详细状态放 `docs/ACP-V2*.md`；共享 `ACP-MATRIX`/`ROADMAP` 只保留 v2 行/节，
  改动要小。`CHANGELOG` 冲突用追加方式解决，不要替换已发布条目。
- **默认仍是 v1**：合并不能引入自动 v2 探测，也不能让 v1 agent 必须加 `--acp-v2`。

## 冲突热点

| 文件 | v2 新增 | 处理 |
|---|---|---|
| `src/acp/client.ts` | v2 连接选择、v2 `initialize`/`prompt`、`onUpdate` 分支、resume/set_title/cancel 方法 | 保留 v1 路径，重新套 `this.v2` 门 |
| `src/server.ts` | v2 resume replay、`/cd` resume fallback、`session/set_title` | 保留 v1 `loadSession` 路径，v2 只做 fallback |
| `src/acp/capabilities.ts` | `v2`/`setTitle` 字段与 `effectiveCapabilitiesV2` | v1 字面量必须保持 `false` |
| `src/acp-replay.ts` | v2 首个 `tool_call_update` 当创建 | 通用 replay 规则，放在 switch 前 |
| `src/acp/v2.ts` | 所有 v2 协议/update/diff/terminal helper | 隔离文件，正常应无冲突 |
| `scripts/e2e-real-tui.sh` | `ACP_V2=1`、`FAKE_AGENT`、v2 restore 断言 | 机械解决；v1 默认必须仍是 v1 fixture |
| `docs/ROADMAP.md`、`docs/ACP-MATRIX.md` | v2 状态行/节 | 详细内容优先放 `docs/ACP-V2.zh.md` |

## 判定同步成功

- `pnpm typecheck`
- v2 unit/schema 测试
- `ACP_V2=1` 的聚焦 TUI 子集（`MODES="plan todo subagent restore-tab cd" ...`）
- 合并触及共享 ACP/翻译/路由代码时，跑完整 `pnpm verify` 验证 v1
- 没有明确指令时，不发版、不打 tag、不部署、不合并 main
