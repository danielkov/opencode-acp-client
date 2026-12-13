#!/usr/bin/env node
/**
 * Real-agent ACP v2 resume/replay probe.
 *
 *   node scripts/e2e-acp-v2-resume.mjs -- claude-agent-acp
 *   CODEX_PATH="$(command -v codex)" node scripts/e2e-acp-v2-resume.mjs -- <codex-acp command>
 *
 * Starts one v2 session, sends a marker prompt, disposes the agent process, then resumes the
 * SAME session in a new process with `replayFrom: start`. The replayed agent text must contain
 * the marker. This is the real counterpart of the fake-agent restore/resume TUI modes.
 *
 * **Spends tokens** (one short turn plus a resume).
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
  console.error('usage: node scripts/e2e-acp-v2-resume.mjs -- <agent command> [args…]');
  process.exit(2);
}
const { AcpClient } = await import(entry);
const options = {
  command,
  args,
  protocolVersion: 2,
  requestTimeoutMs: 30_000,
  promptTimeoutMs: 120_000,
  onLog: (line) => {
    if (/error|refus|fail|timed out/i.test(line)) console.error(line);
  },
};
const MARKER = 'V2_RESUME_MARKER';
let first;
try {
  first = new AcpClient(options);
  const caps = await first.initialize();
  if (!caps.v2) throw new Error('agent did not negotiate ACP v2');
  const session = await first.newSession(process.cwd());
  const result = await first.prompt(session.sessionId, [
    { type: 'text', text: `Remember exactly this marker: ${MARKER}. Reply briefly.` },
  ]);
  console.log(`session: ${session.sessionId} (${String(result.stopReason)})`);
  await first.dispose();
  first = undefined;

  const resumed = new AcpClient(options);
  try {
    await resumed.initialize();
    const updates = [];
    resumed.on('update', (_id, update) => updates.push(update));
    const response = await resumed.resumeSession(session.sessionId, process.cwd(), { replay: true });
    const text = updates
      .filter((update) => update.sessionUpdate === 'agent_message_chunk')
      .map((update) => update['content']?.text ?? '')
      .join('');
    if (!text.includes(MARKER)) {
      throw new Error(`replayed text did not contain ${MARKER}: ${text.slice(0, 300)}`);
    }
    console.log(`resume: ${updates.length} updates, marker replayed, configOptions=${response.configOptions?.length ?? 0}`);
    console.log('v2 resume probe passed');
  } finally {
    await resumed.dispose();
  }
} finally {
  await first?.dispose();
}
