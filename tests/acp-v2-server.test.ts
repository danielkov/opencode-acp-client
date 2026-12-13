import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BridgeServer } from '../src/server.js';

const FAKE_V2 = fileURLToPath(new URL('./fake-acp-v2-agent.mjs', import.meta.url));
const servers: BridgeServer[] = [];
const dirs: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  while (servers.length) await servers.pop()?.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('ACP v2 through the bridge', () => {
  it('auto-probes v2 when no explicit protocol version is set', async () => {
    vi.stubEnv('OPENCODE_ACP_CLIENT_ACP_AUTO', '1');
    const dir = mkdtempSync(join(tmpdir(), 'oac-acp-auto-v2-'));
    dirs.push(dir);
    const server = new BridgeServer({
      command: process.execPath,
      args: [FAKE_V2],
      directory: dir,
      port: 0,
      onLog: () => undefined,
    });
    servers.push(server);
    const { host, port } = await server.listen();
    const base = `http://${host}:${port}`;
    const created = await fetch(`${base}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const sessionId = ((await created.json()) as { data: { id: string } }).data.id;
    await fetch(`${base}/api/session/${sessionId}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'auto v2' }),
    });
    let text = '';
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const messages = (await (
        await fetch(`${base}/api/session/${sessionId}/message?limit=20&order=desc`)
      ).json()) as { data: Array<{ content?: Array<{ type?: string; text?: string }> }> };
      text = messages.data.flatMap((message) => message.content ?? []).map((part) => part.text ?? '').join('');
      if (text.includes('hello from ACP v2')) break;
      await new Promise((done) => setTimeout(done, 100));
    }
    expect(text).toContain('hello from ACP v2');
  });

  it('falls back to v1 when the auto v2 probe fails', async () => {
    vi.stubEnv('OPENCODE_ACP_CLIENT_ACP_AUTO', '1');
    const dir = mkdtempSync(join(tmpdir(), 'oac-acp-auto-v1-'));
    dirs.push(dir);
    const server = new BridgeServer({
      command: process.execPath,
      args: [fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url))],
      directory: dir,
      port: 0,
      env: { FAKE_ACP_MODELS: '1', FAKE_ACP_REPLY: 'AUTO_V1_OK' },
      onLog: () => undefined,
    });
    servers.push(server);
    const { host, port } = await server.listen();
    const base = `http://${host}:${port}`;
    const created = await fetch(`${base}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const sessionId = ((await created.json()) as { data: { id: string } }).data.id;
    const prompted = await fetch(`${base}/api/session/${sessionId}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'fallback' }),
    });
    expect(prompted.status).toBe(200);
  });

  it('runs a v2 prompt and projects the assistant text into the transcript', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'oac-acp-v2-'));
    dirs.push(dir);
    const server = new BridgeServer({
      command: process.execPath,
      args: [FAKE_V2],
      directory: dir,
      port: 0,
      acpProtocolVersion: 2,
      onLog: () => undefined,
    });
    servers.push(server);
    const { host, port } = await server.listen();
    const base = `http://${host}:${port}`;

    const created = await fetch(`${base}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(created.status).toBe(200);
    const sessionId = ((await created.json()) as { data: { id: string } }).data.id;

    const prompted = await fetch(`${base}/api/session/${sessionId}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'hello v2' }),
    });
    expect(prompted.status).toBe(200);

    let text = '';
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const messages = (await (
        await fetch(`${base}/api/session/${sessionId}/message?limit=20&order=desc`)
      ).json()) as { data: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> };
      text = messages.data
        .flatMap((message) => message.content ?? [])
        .filter((part) => part.type === 'text')
        .map((part) => part.text ?? '')
        .join('');
      if (text.includes('hello from ACP v2')) break;
      await new Promise((done) => setTimeout(done, 100));
    }
    expect(text).toContain('hello from ACP v2');
  });
});
