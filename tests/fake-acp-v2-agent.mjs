#!/usr/bin/env node
/** Minimal ACP v2 Preview agent for the dual-stack client tests. */
import readline from 'node:readline';

let nextSession = 0;
const session = () => `v2-session-${++nextSession}`;
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const update = (sessionId, value) =>
  send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: value } });

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message && message.id === 'elicit_1' && !message.method) {
    const id = 'v2-session-1';
    update(id, {
      sessionUpdate: 'agent_message_chunk',
      messageId: 'msg_agent_1',
      content: { type: 'text', text: 'elicitation answered' },
    });
    setTimeout(() => update(id, { sessionUpdate: 'state_update', state: 'idle', stopReason: 'end_turn' }), 20);
    return;
  }
  if (message && message.id === 'perm_1' && !message.method) {
    const id = 'v2-session-1';
    update(id, {
      sessionUpdate: 'agent_message_chunk',
      messageId: 'msg_agent_1',
      content: { type: 'text', text: 'permission answered' },
    });
    setTimeout(() => update(id, { sessionUpdate: 'state_update', state: 'idle', stopReason: 'end_turn' }), 20);
    return;
  }
  if (!message || typeof message.method !== 'string') return;
  const reply = (result) => send({ jsonrpc: '2.0', id: message.id, result });

  if (message.method === 'initialize') {
    reply({
      protocolVersion: 2,
      info: { name: 'fake-v2', title: 'Fake V2', version: '1.0.0' },
      capabilities: { session: process.env.FAKE_V2_TITLE === '1' ? { title: {} } : {} },
    });
    return;
  }
  if (message.method === 'session/new') {
    const id = session();
    reply({
      sessionId: id,
      configOptions: [{
        configId: 'mode',
        name: 'Mode',
        category: 'mode',
        type: 'select',
        currentValue: 'default',
        options: [{ value: 'default', name: 'Default' }, { value: 'plan', name: 'Plan' }],
      }],
      availableCommands: [],
    });
    return;
  }
  if (message.method === 'tool_call/cancel' || message.method === 'terminal/cancel') {
    reply({});
    return;
  }
  if (message.method === 'session/set_title') {
    reply({ title: message.params?.title });
    return;
  }
  if (message.method === 'session/resume') {
    reply({ configOptions: [], availableCommands: [] });
    return;
  }
  if (message.method === 'session/set_config_option') {
    if (message.params?.type !== 'id') {
      send({ jsonrpc: '2.0', id: message.id, error: { code: -32602, message: 'missing v2 id envelope' } });
      return;
    }
    reply({ configOptions: [{
      configId: 'mode', name: 'Mode', category: 'mode', type: 'select',
      currentValue: message.params.value,
      options: [{ value: 'default', name: 'Default' }, { value: 'plan', name: 'Plan' }],
    }] });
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
    if (process.env.FAKE_V2_CANCEL === '1') {
      return;
    }
    if (process.env.FAKE_V2_PERMISSION === '1') {
      send({
        jsonrpc: '2.0',
        id: 'perm_1',
        method: 'session/request_permission',
        params: {
          sessionId: id,
          title: 'Allow v2 tool?',
          subject: { type: 'tool_call', toolCall: { toolCallId: 'tool_1', title: 'v2 tool', kind: 'execute' } },
          options: [
            { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
            { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
          ],
        },
      });
      return;
    }
    if (process.env.FAKE_V2_ELICIT === '1') {
      send({
        jsonrpc: '2.0',
        id: 'elicit_1',
        method: 'elicitation/create',
        params: {
          mode: 'form',
          sessionId: id,
          message: 'Need a value',
          requestedSchema: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] },
        },
      });
      return;
    }
    // Let the bridge attach its translator after session/new/config reconciliation, like a real
    // agent that starts streaming after the prompt response.
    setTimeout(() => {
      if (process.env.FAKE_V2_TERMINAL === '1') {
        update(id, {
          sessionUpdate: 'tool_call_update',
          toolCallId: 'term_tool_1',
          title: 'run command',
          kind: 'execute',
          status: 'in_progress',
          content: [{ type: 'terminal', terminalId: 'term_1' }],
        });
        update(id, { sessionUpdate: 'terminal_update', terminalId: 'term_1', command: 'echo TERM' });
        update(id, {
          sessionUpdate: 'terminal_output_chunk',
          terminalId: 'term_1',
          data: Buffer.from('TERM_OUTPUT_OK\n').toString('base64'),
        });
        update(id, {
          sessionUpdate: 'terminal_update',
          terminalId: 'term_1',
          exitStatus: { exitCode: 0 },
        });
      }
      if (process.env.FAKE_V2_DIFF === '1') {
        update(id, {
          sessionUpdate: 'tool_call_update',
          toolCallId: 'diff_1',
          title: 'patch one file',
          kind: 'edit',
          status: 'completed',
          content: [{
            type: 'diff',
            changes: [{ path: '/tmp/v2-diff.ts', operation: 'modify' }],
            patch: {
              format: 'git_patch',
              text: '--- a/tmp/v2-diff.ts\n+++ b/tmp/v2-diff.ts\n@@ -1 +1 @@\n-old line\n+new line\n',
            },
          }],
        });
      }
      if (process.env.FAKE_V2_UPSERT === '1') {
        update(id, {
          sessionUpdate: 'agent_message',
          messageId: 'msg_agent_1',
          content: [{ type: 'text', text: 'hello from ACP v2' }],
        });
      } else {
        update(id, {
          sessionUpdate: 'agent_message_chunk',
          messageId: 'msg_agent_1',
          content: { type: 'text', text: 'hello from ACP v2' },
        });
      }
      if (process.env.FAKE_V2_TOOL === '1') {
        update(id, {
          sessionUpdate: 'tool_call_update',
          toolCallId: 'tool_1',
          title: 'echo v2',
          kind: 'execute',
          status: 'pending',
          rawInput: { command: 'echo v2' },
        });
        update(id, {
          sessionUpdate: 'tool_call_update',
          toolCallId: 'tool_1',
          title: 'echo v2',
          kind: 'execute',
          status: 'completed',
          rawInput: { command: 'echo v2' },
          rawOutput: { output: 'v2', exitCode: 0 },
        });
      }
      update(id, { sessionUpdate: 'state_update', state: 'idle', stopReason: 'end_turn' });
    }, 200);
    return;
  }
  if (message.method === 'session/cancel') {
    update(message.params.sessionId, { sessionUpdate: 'state_update', state: 'idle', stopReason: 'cancelled' });
    return;
  }
  if (message.id !== undefined) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'method not found' } });
  }
});
