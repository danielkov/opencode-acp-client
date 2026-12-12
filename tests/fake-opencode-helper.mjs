#!/usr/bin/env node
/**
 * A tiny `opencode serve` stand-in for unit tests. It is not the real page; it only has the
 * project/worktree surface the service tests exercise, with opencode's directory-derived project ID.
 * Keeping the unit suite independent of a real opencode install is AGENTS.md's rule.
 */
import { createHash } from 'node:crypto';
import http from 'node:http';
import { realpathSync } from 'node:fs';

const args = process.argv.slice(2);
if (args.includes('--version')) {
  process.stdout.write('2.5.0\n');
  process.exit(0);
}
if (!args.includes('serve')) process.exit(2);

const projects = new Map();
const idFor = (directory) => createHash('sha1').update(`directory:${directory}`).digest('hex');

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://helper');
  const send = (body, status = 200) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><title>fake opencode helper</title>');
    return;
  }
  if (url.pathname === '/api/location') {
    const requested = url.searchParams.get('location[directory]') ?? process.cwd();
    const directory = realpathSync(requested);
    const id = idFor(directory);
    projects.set(id, { id, canonical: directory, sandboxes: [], time: { created: 1, updated: 1, active: 1 } });
    send({ directory: requested, project: { id, directory: requested, canonical: directory } });
    return;
  }
  if (url.pathname === '/api/project/current') {
    const first = [...projects.values()][0];
    send({ id: first?.id ?? idFor(process.cwd()), directory: first?.canonical ?? process.cwd() });
    return;
  }
  if (url.pathname === '/api/project') {
    send([...projects.values()]);
    return;
  }
  if (url.pathname === '/api/worktree') {
    send([]);
    return;
  }
  if (url.pathname === '/api/worktree/refresh') {
    res.writeHead(204);
    res.end();
    return;
  }
  send({ error: 'not found' }, 404);
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  process.stdout.write(`server listening on http://127.0.0.1:${port}\n`);
});
