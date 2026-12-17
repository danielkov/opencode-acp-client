import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { BridgeServer } from '../src/server.js';

const servers: BridgeServer[] = [];
const dirs: string[] = [];
const helpers: Array<import('node:http').Server> = [];
const FAKE_AGENT = fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url));

async function start(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'oac-pair-'));
  dirs.push(dir);
  const server = new BridgeServer({
    command: process.execPath,
    args: [FAKE_AGENT],
    directory: dir,
    port: 0,
    webPassword: 'pair-password',
    env: { FAKE_ACP_MODELS: '1' },
    onLog: () => {},
  });
  servers.push(server);
  const { host, port } = await server.listen();
  return `http://${host}:${port}`;
}

afterEach(async () => {
  while (servers.length) await servers.pop()?.close();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('opencode v2.1-v2.6 browser pairing endpoints', () => {
  it('issues a code and a JSON accept redeems it to a usable token', async () => {
    const url = await start();
    const issued = await fetch(`${url}/api/pair`, { method: 'POST' });
    expect(issued.status).toBe(200);
    const code = ((await issued.json()) as { code: string; expires_in: number });
    expect(code.code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(code.expires_in).toBe(300);
    const redeemed = await fetch(`${url}/auth/connect/${encodeURIComponent(code.code)}`, {
      headers: { accept: 'application/json' },
    });
    expect(redeemed.status).toBe(200);
    const body = (await redeemed.json()) as { token: string };
    expect(typeof body.token).toBe('string');
    // v2.6 Rune sends the token as the Basic password on later API calls.
    const info = await fetch(`${url}/api/info`, {
      headers: { authorization: `Basic ${Buffer.from(`opencode:${body.token}`).toString('base64')}` },
    });
    expect(info.status).toBe(200);
  });

  it('sets a browser cookie and redirects to the Rune pair hash', async () => {
    const url = await start();
    const code = ((await (await fetch(`${url}/api/pair`, { method: 'POST' })).json()) as { code: string }).code;
    const response = await fetch(`${url}/auth/connect/${encodeURIComponent(code)}`, {
      headers: { accept: 'text/html' },
      redirect: 'manual',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(`/#pair=${code}`);
    expect(response.headers.get('set-cookie')).toContain('oc_acp_auth=');
    // Legacy v2.1-v2.5 browsers ignore the hash but still use this bridge cookie.
    const cookie = response.headers.get('set-cookie')!.split(';')[0]!;
    const info = await fetch(`${url}/api/info`, { headers: { cookie } });
    expect(info.status).toBe(200);
  });

  it('exposes a helper-aware persistentPty capability', async () => {
    const url = await start();
    const info = (await (await fetch(`${url}/api/info`)).json()) as { capabilities?: { persistentPty?: boolean } };
    expect(info.capabilities?.persistentPty).toBe(false);
  });

  it('returns SessionInbox.User with both time spellings for v2.0-v2.6 compatibility', async () => {
    const url = await start();
    const created = await fetch(`${url}/api/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const session = ((await created.json()) as { data: { id: string } }).data.id;
    const response = await fetch(`${url}/api/session/${session}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'msg_shape', text: 'hello' }),
    });
    const body = (await response.json()) as {
      data?: {
        id?: string;
        sessionID?: string;
        type?: string;
        time?: { created?: number };
        timeCreated?: number;
        payload?: { text?: string };
        delivery?: string;
      };
    };
    expect(body.data).toMatchObject({ id: 'msg_shape', sessionID: session, type: 'user', delivery: 'steer' });
    expect(typeof body.data?.time?.created).toBe('number');
    expect(typeof body.data?.timeCreated).toBe('number');
    expect(body.data?.payload?.text).toBe('hello');
  });
});

describe('helper capability and pairing compatibility', () => {
  it('advertises persistentPty when the helper reports it', async () => {
    const helper = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ version: '2.6.0', capabilities: { persistentPty: true } }));
    });
    await new Promise<void>((resolve) => helper.listen(0, '127.0.0.1', resolve));
    helpers.push(helper);
    const port = (helper.address() as { port: number }).port;
    const dir = mkdtempSync(join(tmpdir(), 'oac-pair-helper-'));
    dirs.push(dir);
    const server = new BridgeServer({ command: process.execPath, args: [FAKE_AGENT], directory: dir, port: 0, webProxy: `http://127.0.0.1:${port}`, env: { FAKE_ACP_MODELS: '1' }, onLog: () => {} });
    servers.push(server);
    const { host, port: bridgePort } = await server.listen();
    const info = (await (await fetch(`http://${host}:${bridgePort}/api/info`)).json()) as { capabilities?: { persistentPty?: boolean } };
    expect(info.capabilities?.persistentPty).toBe(true);
 });

  it('allows a browser navigation then JSON redemption of the same code', async () => {
    const url = await start();
    const code = ((await (await fetch(`${url}/api/pair`, { method: 'POST' })).json()) as { code: string }).code;
    const browser = await fetch(`${url}/auth/connect/${code}`, { headers: { accept: 'text/html' }, redirect: 'manual' });
    expect(browser.status).toBe(302);
    const json = await fetch(`${url}/auth/connect/${code}`, { headers: { accept: 'application/json' } });
    expect(json.status).toBe(200);
    const body = (await json.json()) as { token: string };
    expect(body.token).toMatch(/^[A-Za-z0-9_-]+$/);
    const again = await fetch(`${url}/auth/connect/${code}`, { headers: { accept: 'application/json' } });
    expect(again.status).toBe(401);
  });
});
