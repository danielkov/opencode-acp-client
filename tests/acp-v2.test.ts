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

  it('adapts a v2 permission request to the v1 handler and settles the turn', async () => {
    let seen: { toolCall?: { toolCallId?: string } } | undefined;
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_PERMISSION: '1' },
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      client.onPermission(async (req) => {
        seen = req as never;
        return { outcome: { outcome: 'selected', optionId: 'allow' } };
      });
      const session = await client.newSession(process.cwd());
      const result = await client.prompt(session.sessionId, [{ type: 'text', text: 'hi' }]);
      expect(result.stopReason).toBe('end_turn');
      expect(seen?.toolCall?.toolCallId).toBe('tool_1');
    } finally {
      await client.dispose();
    }
  });

  it('adapts a v2 form elicitation to the v1 handler', async () => {
    let seen: { requestedSchema?: { properties?: Record<string, unknown> } } | undefined;
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_ELICIT: '1' },
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      client.onElicitation(async (req) => {
        seen = req as never;
        return { action: 'accept', content: { value: 'ok' } };
      });
      const session = await client.newSession(process.cwd());
      const result = await client.prompt(session.sessionId, [{ type: 'text', text: 'hi' }]);
      expect(result.stopReason).toBe('end_turn');
      expect(seen?.requestedSchema?.properties?.['value']).toBeDefined();
    } finally {
      await client.dispose();
    }
  });

  it('normalises a v2 tool_call_update into the v1 tool surface', async () => {
    const updates: Array<{ sessionUpdate?: string; toolCallId?: string; status?: string }> = [];
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_TOOL: '1' },
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      client.on('update', (_session, update) => updates.push(update as never));
      const session = await client.newSession(process.cwd());
      await client.prompt(session.sessionId, [{ type: 'text', text: 'hi' }]);
      expect(updates.some((u) => u.sessionUpdate === 'tool_call_update' && u.toolCallId === 'tool_1')).toBe(true);
    } finally {
      await client.dispose();
    }
  });

  it('settles a v2 prompt as cancelled after session/cancel', async () => {
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_CANCEL: '1' },
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      const session = await client.newSession(process.cwd());
      const pending = client.prompt(session.sessionId, [{ type: 'text', text: 'wait' }]);
      setTimeout(() => client.cancel(session.sessionId), 50);
      const result = await pending;
      expect(result.stopReason).toBe('cancelled');
    } finally {
      await client.dispose();
    }
  });

  it('routes v2 agent-owned terminal output onto its tool card', async () => {
    const updates: Array<{ sessionUpdate?: string; toolCallId?: string; content?: Array<{ content?: { text?: string } }> }> = [];
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_TERMINAL: '1' },
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      client.on('update', (_session, update) => updates.push(update as never));
      const session = await client.newSession(process.cwd());
      await client.prompt(session.sessionId, [{ type: 'text', text: 'hi' }]);
      const text = updates
        .filter((u) => u.sessionUpdate === 'tool_call_update' && u.toolCallId === 'term_tool_1')
        .flatMap((u) => u.content ?? [])
        .map((part) => part.content?.text ?? '')
        .join('');
      expect(text).toContain('TERM_OUTPUT_OK');
    } finally {
      await client.dispose();
    }
  });

  it('converts v2 structured diff content to the v1 diff the translator renders', async () => {
    const updates: Array<{ sessionUpdate?: string; content?: Array<{ type?: string; path?: string; newText?: string }> }> = [];
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_DIFF: '1' },
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      client.on('update', (_session, update) => updates.push(update as never));
      const session = await client.newSession(process.cwd());
      await client.prompt(session.sessionId, [{ type: 'text', text: 'hi' }]);
      const diff = updates
        .flatMap((u) => u.content ?? [])
        .find((part) => part.type === 'diff');
      expect(diff?.path).toBe('/tmp/v2-diff.ts');
      expect(diff?.newText).toContain('new line');
    } finally {
      await client.dispose();
    }
  });

  it('turns an upsert-only v2 agent message into a v1 chunk', async () => {
    const updates: Array<{ sessionUpdate?: string; content?: { text?: string } }> = [];
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_UPSERT: '1' },
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      client.on('update', (_session, update) => updates.push(update as never));
      const session = await client.newSession(process.cwd());
      await client.prompt(session.sessionId, [{ type: 'text', text: 'hi' }]);
      const text = updates
        .filter((u) => u.sessionUpdate === 'agent_message_chunk')
        .map((u) => u.content?.text ?? '')
        .join('');
      expect(text).toBe('hello from ACP v2');
    } finally {
      await client.dispose();
    }
  });

  it('exposes v2 tool/terminal cancellation only on a v2 connection', async () => {
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      const session = await client.newSession(process.cwd());
      await expect(client.cancelToolCall(session.sessionId, 'tool_1')).resolves.toBeUndefined();
      await expect(client.cancelTerminal(session.sessionId, 'term_1')).resolves.toBeUndefined();
    } finally {
      await client.dispose();
    }
  });

  it('calls v2 session/set_title when the agent advertises the capability', async () => {
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      env: { FAKE_V2_TITLE: '1' },
      promptTimeoutMs: 5000,
      onLog: (line) => console.log('LOG', line),
    });
    try {
      const caps = await client.initialize();
      expect(caps.setTitle).toBe(true);
      const session = await client.newSession(process.cwd());
      await expect(client.setTitle(session.sessionId, 'Renamed by v2')).resolves.toBe('Renamed by v2');
    } finally {
      await client.dispose();
    }
  });

  it('uses the v2 id envelope for session/set_config_option', async () => {
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      const session = await client.newSession(process.cwd());
      const options = await client.setConfig(session.sessionId, 'mode', 'plan');
      expect(options.find((option) => (option.configId ?? option.id) === 'mode')?.currentValue).toBe('plan');
    } finally {
      await client.dispose();
    }
  });

  it('resumes a v2 session with the v2 mcpServers shape', async () => {
    const client = new AcpClient({
      command: process.execPath,
      args: [FAKE_V2],
      protocolVersion: 2,
      promptTimeoutMs: 5000,
      onLog: () => undefined,
    });
    try {
      await client.initialize();
      const session = await client.newSession(process.cwd());
      const resumed = await client.resumeSession(session.sessionId, process.cwd());
      expect(resumed.configOptions).toEqual([]);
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
