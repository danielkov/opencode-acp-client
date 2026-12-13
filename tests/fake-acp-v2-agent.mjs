#!/usr/bin/env node
/** Minimal ACP v2 Preview agent for the dual-stack client tests. */
import readline from 'node:readline';

let nextSession = 0;
const session = () => `v2-session-${++nextSession}`;
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (!message || typeof message.method !== 'string') return;
  const reply = (result) => send({ jsonrpc: '2.0', id: message.id, result });
  const update = (sessionId, value) =>
    send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: value } });

  if (message.method === 'initialize') {
    reply({
      protocolVersion: 2,
      info: { name: 'fake-v2', title: 'Fake V2', version: '1.0.0' },
      capabilities: { session: {} },
    });
    return;
  }
  if (message.method === 'session/new') {
    const id = session();
    reply({ sessionId: id, configOptions: [], availableCommands: [] });
    return;
  }
  if (message.method === 'session/resume') {
    reply({ configOptions: [], availableCommands: [] });
    return;
  }
  if (message.method === 'session/list') {
    reply({ sessions: [] });
    return;
  }
  if (message.method === 'session/prompt') {
    const id = message.params.sessionId;
    reply({ messageId: 'msg_user_1' });
    update(id, { sessionUpdate: 'state_update', state: 'running' });
    update(id, {
      sessionUpdate: 'agent_message_chunk',
      messageId: 'msg_agent_1',
      content: { type: 'text', text: 'hello from ACP v2' },
    });
    setTimeout(() => update(id, { sessionUpdate: 'state_update', state: 'idle', stopReason: 'end_turn' }), 20);
    return;
  }
  if (message.method === 'session/cancel') return;
  if (message.id !== undefined) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'method not found' } });
  }
});
