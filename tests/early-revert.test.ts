import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { BridgeServer } from '../src/server.js';

const servers: BridgeServer[] = [];
const dirs: string[] = [];
const FAKE_AGENT = fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url));

async function start(env: Record<string, string>): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'oac-revert-'));
  dirs.push(dir);
  const server = new BridgeServer({
    command: process.execPath,
    args: [FAKE_AGENT],
    directory: dir,
    port: 0,
    env: { FAKE_ACP_MODELS: '1', ...env },
    onLog: () => {},
  });
  servers.push(server);
  const { host, port } = await server.listen();
  return `http://${host}:${port}`;
}

async function waitRunning(url: string, session: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const active = (await (await fetch(`${url}/api/session/active`)).json()) as { data?: Record<string, unknown> };
    if (active.data && session in active.data) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error('session never became active');
}

afterEach(async () => {
  while (servers.length) await servers.pop()?.close();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('v2.6 early-interrupt prompt takeback', () => {
  it('accepts interrupt -> wait -> revert.stage(files:false) -> revert.commit and removes the unanswered row', async () => {
    const url = await start({ FAKE_ACP_HANG: '1' });
    const created = await fetch(`${url}/api/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const session = ((await created.json()) as { data: { id: string } }).data.id;
    const pending = fetch(`${url}/api/session/${session}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'msg_early', text: 'take me back' }),
    });
    await waitRunning(url, session);
    const interrupted = await fetch(`${url}/api/session/${session}/interrupt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ resume: true }),
    });
    expect(interrupted.status).toBe(200);
    expect(await interrupted.json()).toMatchObject({ interrupted: true });
    expect((await pending).status).toBe(200);
    expect((await fetch(`${url}/api/experimental/session/${session}/wait`, { method: 'POST' })).status).toBe(204);
    const staged = await fetch(`${url}/api/session/${session}/revert/stage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messageID: 'msg_early', files: false }),
    });
    expect(staged.status).toBe(200);
    expect(await staged.json()).toMatchObject({ data: { messageID: 'msg_early' } });
    const committed = await fetch(`${url}/api/session/${session}/revert/commit`, { method: 'POST' });
    expect(committed.status).toBe(204);
    const messages = (await (await fetch(`${url}/api/session/${session}/message`)).json()) as {
      data: Array<{ id: string }>;
    };
    expect(messages.data.map((item) => item.id)).not.toContain('msg_early');
  });

  it('keeps explicit /undo refusals for both old and new clients', async () => {
    const url = await start({ FAKE_ACP_SCENARIO: 'rich-turn' });
    const created = await fetch(`${url}/api/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const session = ((await created.json()) as { data: { id: string } }).data.id;
    const response = await fetch(`${url}/api/session/${session}/revert/stage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messageID: 'msg_x', files: [] }),
    });
    expect(response.status).toBe(409);
  });
});
