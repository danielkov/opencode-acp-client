#!/usr/bin/env node
/**
 * Real-agent ACP v2 probe.
 *
 *   pnpm build
 *   node scripts/e2e-acp-v2.mjs -- claude-agent-acp
 *   CODEX_PATH="$(command -v codex)" node scripts/e2e-acp-v2.mjs -- <codex-acp command>
 *
 * PROMPT=1 sends a tiny prompt and requires a settled turn; the default only negotiates v2 and
 * creates a session, so it spends no model tokens.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const entry = join(process.cwd(), 'dist', 'acp', 'client.js');
if (!existsSync(entry)) {
  console.error('build first: pnpm build');
  process.exit(2);
}
const dash = process.argv.indexOf('--');
const command = dash >= 0 ? process.argv[dash + 1] : undefined;
const args = dash >= 0 ? process.argv.slice(dash + 2) : [];
if (!command) {
  console.error('usage: node scripts/e2e-acp-v2.mjs -- <agent command> [args…]');
  process.exit(2);
}
const { AcpClient } = await import(entry);
const client = new AcpClient({
  command,
  args,
  protocolVersion: 2,
  requestTimeoutMs: 30_000,
  promptTimeoutMs: 120_000,
  onLog: (line) => {
    if (/error|refus|fail|timed out/i.test(line)) console.error(line);
  },
});

try {
  const caps = await client.initialize();
  console.log(`caps: ${caps.agentName} v2=${caps.v2} list=${caps.listSessions} resume=${caps.resumeSessions}`);
  if (!caps.v2) throw new Error('agent did not negotiate ACP v2');
  const session = await client.newSession(process.cwd());
  console.log(`session: ${session.sessionId}`);
  if (process.env.PROMPT === '1') {
    const result = await client.prompt(session.sessionId, [
      { type: 'text', text: 'Reply with exactly V2_PROBE_OK and nothing else.' },
    ]);
    console.log(`prompt: stopReason=${String(result.stopReason)}`);
  }
  console.log('v2 probe passed');
} finally {
  await client.dispose();
}
