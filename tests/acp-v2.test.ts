import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { AcpClient } from '../src/acp/client.js';

const FAKE_V2 = fileURLToPath(new URL('./fake-acp-v2-agent.mjs', import.meta.url));

describe('ACP v2 dual stack', () => {
  it('negotiates v2, accepts a prompt acknowledgement, and resolves the turn on idle state', async () => {
    const updates: Array<{ sessionUpdate?: string; state?: string; stopReason?: string }> = [];
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      const caps = await client.initialize();
      expect(caps.v2).toBe(true);
      expect(caps.resumeSessions).toBe(true);
      client.on('update', (_session, update) => updates.push(update as never));
      const session = await client.newSession(process.cwd());
      const result = await client.prompt(session.sessionId, [{ type: 'text', text: 'hi' }]);
      expect(result.stopReason).toBe('end_turn');
      expect(updates.some((u) => u.sessionUpdate === 'agent_message_chunk')).toBe(true);
      expect(updates.some((u) => u.sessionUpdate === 'state_update')).toBe(false);
    } finally {
      await client.dispose();
    }
  });

  it('keeps v1 negotiation unchanged when the caller asks for v1', async () => {
    const client = new AcpClient({
      command: process.execPath,
      args: [fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url))],
      protocolVersion: 1,
      onLog: () => undefined,
    });
    try {
      const caps = await client.initialize();
      expect(caps.v2).toBe(false);
    } finally {
      await client.dispose();
    }
  });
});
