import { mkdtempSync, rmSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { BridgeServer } from '../src/server.js';

const servers: BridgeServer[] = [];
const dirs: string[] = [];
const FAKE_AGENT = fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url));

afterEach(async () => {
  while (servers.length) await servers.pop()?.close();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

async function start(host: string): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'oac-auth401-'));
  dirs.push(dir);
  const server = new BridgeServer({
    command: process.execPath,
    args: [FAKE_AGENT],
    directory: dir,
    port: 0,
    host,
    webPassword: 'secret',
    env: { FAKE_ACP_MODELS: '1' },
    onLog: () => {},
  });
  servers.push(server);
  const { port } = await server.listen();
  return port;
}

describe('auth 401 cookie handling', () => {
  it('does not return a cookie-clearing Set-Cookie when no session cookie was presented', async () => {
    const lan = Object.values(networkInterfaces())
      .flat()
      .find((entry) => entry && entry.family === 'IPv4' && !entry.internal)?.address;
    if (!lan) return;
    const port = await start('0.0.0.0');
    const response = await fetch(`http://${lan}:${port}/api/info`);
    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
