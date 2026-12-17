import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { BridgeServer } from '../src/server.js';

const servers: BridgeServer[] = [];
const dirs: string[] = [];
const helpers: Array<import('node:http').Server> = [];
const FAKE_AGENT = fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url));

afterEach(async () => {
  while (servers.length) await servers.pop()?.close();
  while (helpers.length) helpers.pop()!.close();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('web UI session URL reload preserves authentication', () => {
  it('mints a durable cookie on ?auth_token and serves /server/<base64>/session/<id> after reload', async () => {
    const helper = createServer((request, response) => {
      if (request.url?.startsWith('/api/')) {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ data: [] }));
        return;
      }
      response.writeHead(200, { 'content-type': 'text/html', etag: '"session-page"' });
      response.end('<!doctype html><html>web ui</html>');
    });
    await new Promise<void>((resolve) => helper.listen(0, '127.0.0.1', resolve));
    helpers.push(helper);
    const helperPort = (helper.address() as { port: number }).port;
    const dir = mkdtempSync(join(tmpdir(), 'oac-web-auth-'));
    dirs.push(dir);
    const server = new BridgeServer({
      command: process.execPath,
      args: [FAKE_AGENT],
      directory: dir,
      port: 0,
      host: '0.0.0.0',
      webPassword: 'secret',
      webProxy: `http://127.0.0.1:${helperPort}`,
      env: { FAKE_ACP_MODELS: '1' },
      onLog: () => {},
    });
    servers.push(server);
    const { port } = await server.listen();
    const token = Buffer.from('opencode:secret').toString('base64');
    const issued = await fetch(`http://127.0.0.1:${port}/?auth_token=${token}`);
    expect(issued.status).toBe(200);
    expect(issued.headers.get('set-cookie')).toContain('oc_acp_auth=');
    expect(issued.headers.get('set-cookie')).toContain('Max-Age=34560000');
    const cookie = issued.headers.get('set-cookie')!.split(';')[0]!;
    const encodedServer = Buffer.from(`http://127.0.0.1:${port}`).toString('base64url');
    const reload = await fetch(`http://127.0.0.1:${port}/server/${encodedServer}/session/ses_reload`, {
      headers: { cookie },
    });
    expect(reload.status).toBe(200);
    expect(reload.headers.get('etag')).toBe('"session-page"');
    expect(await reload.text()).toContain('web ui');
  });
});
