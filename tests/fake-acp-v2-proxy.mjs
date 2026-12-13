#!/usr/bin/env node
/**
 * Test-only ACP v2 wrapper around the v1 fake agent.
 *
 * The v1 fixture has years of scenarios (tools, plans, permissions, forms, replay). Rewriting all
 * of them for v2 would duplicate the agent. This proxy speaks v2 to the bridge, spawns the same v1
 * fixture, and translates both directions:
 *
 *   v2 bridge <-> this proxy <-> tests/fake-acp-agent.mjs (v1)
 *
 * It is deliberately a fixture, not product code: the bridge's own v2 client is what the unit and
 * real-adapter tests exercise. It lets the real-TUI acceptance run the same scenarios over v2.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

const V1 = fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url));
const child = spawn(process.execPath, [V1], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: process.env,
});

const send = (object) => process.stdout.write(`${JSON.stringify(object)}\n`);
const toChild = (object) => child.stdin.write(`${JSON.stringify(object)}\n`);
const log = (line) => process.stderr.write(`[v2-proxy] ${line}\n`);

let nextChildId = 0;
let nextProxyId = 0;
let nextUserMessage = 0;
/** child request id -> proxy id (agent -> client) */
const childRequests = new Map();
/** proxy id -> child request id (agent -> client, reverse lookup) */
const childByProxy = new Map();
/** bridge request id -> { childId, method } (client -> agent) */
const clientRequests = new Map();
/** child id -> bridge id (client -> agent, reverse lookup) */
const clientByChild = new Map();
/** child prompt id -> session id */
const childPrompts = new Map();
const messageIds = new Map();
/** Latest v1 config options per session, used when a load/resume response omits them. */
const configBySession = new Map();

function v2ConfigOptions(options) {
  if (!Array.isArray(options)) return [];
  return options.map((option) => {
    if (!option || typeof option !== 'object') return option;
    const { id, ...rest } = option;
    return id !== undefined && rest.configId === undefined ? { ...rest, configId: id } : rest;
  });
}

function v2DiffContent(content) {
  if (!Array.isArray(content)) return content;
  return content.flatMap((block) => {
    if (!block || typeof block !== 'object' || block.type !== 'diff' || typeof block.path !== 'string') return [block];
    const oldText = typeof block.oldText === 'string' ? block.oldText : null;
    const newText = typeof block.newText === 'string' ? block.newText : '';
    const oldLines = oldText === null ? [] : oldText.split('\n');
    const newLines = newText.split('\n');
    const operation = oldText === null ? 'add' : newText === '' ? 'delete' : 'modify';
    const header = oldText === null ? '@@ -0,0' : '@@ -1,' + String(oldLines.length);
    const tail = '@@ -' + String(oldLines.length) + ' +1,' + String(newLines.length) + ' @@';
    const body = [
      `diff --git a/${block.path} b/${block.path}`,
      `--- ${oldText === null ? '/dev/null' : `a/${block.path}`}`,
      `+++ b/${block.path}`,
      oldText === null ? '@@ -0,0 +1,' + String(newLines.length) + ' @@' : tail,
      ...oldLines.map((line) => `-${line}`),
      ...newLines.map((line) => `+${line}`),
    ].join('\n');
    return [{
      type: 'diff',
      changes: [{ path: block.path, operation }],
      patch: { format: 'git_patch', text: body },
    }];
  });
}

function translateUpdate(update) {
  if (!update || typeof update !== 'object') return undefined;
  const kind = update.sessionUpdate;
  const withMessageId = () => {
    if (typeof update.messageId === 'string') return update;
    const key = String(kind);
    let id = messageIds.get(key);
    if (!id) {
      id = `proxy-${kind}-${messageIds.size + 1}`;
      messageIds.set(key, id);
    }
    return { ...update, messageId: id };
  };
  switch (kind) {
    case 'agent_message_chunk':
    case 'agent_thought_chunk':
    case 'user_message_chunk':
      return withMessageId();
    case 'tool_call':
      return { ...update, sessionUpdate: 'tool_call_update', ...(update.content ? { content: v2DiffContent(update.content) } : {}) };
    case 'tool_call_update':
      return update.content ? { ...update, content: v2DiffContent(update.content) } : update;
    case 'plan':
      return {
        ...update,
        sessionUpdate: 'plan_update',
        plan: { type: 'items', planId: 'proxy-plan-1', entries: update.entries ?? [] },
      };
    case 'available_commands_update':
    case 'config_option_update':
      return { ...update, configOptions: v2ConfigOptions(update.configOptions) };
    case 'session_info_update':
    case 'usage_update':
      return update;
    case 'current_mode_update':
      return undefined;
    default:
      return update;
  }
}

function translateBridgeResult(method, result, requestSessionId) {
  if (method === 'initialize') {
    const info = result?.agentInfo ?? {};
    const caps = result?.agentCapabilities ?? {};
    return {
      protocolVersion: 2,
      info: {
        name: info.name ?? 'fake-v1-proxy',
        ...(info.title ? { title: info.title } : {}),
        version: info.version ?? '0.0.0',
      },
      capabilities: {
        session: {
          ...(caps.promptCapabilities ? { prompt: caps.promptCapabilities } : {}),
        },
      },
    };
  }
  if (method === 'session/resume' || method === 'session/set_config_option') {
    const sessionId = result?.sessionId ?? requestSessionId;
    return {
      ...(method === 'session/resume' ? { availableCommands: result?.availableCommands ?? [] } : {}),
      configOptions: v2ConfigOptions(
        Array.isArray(result?.configOptions) && result.configOptions.length > 0
          ? result.configOptions
          : configBySession.get(sessionId) ?? [],
      ),
    };
  }
  if (method === 'session/new') {
    if (Array.isArray(result?.configOptions) && result.configOptions.length > 0) {
      configBySession.set(result.sessionId, result.configOptions);
    }
    return {
      sessionId: result?.sessionId,
      configOptions: v2ConfigOptions(
        Array.isArray(result?.configOptions) && result.configOptions.length > 0
          ? result.configOptions
          : configBySession.get(result?.sessionId) ?? [],
      ),
      availableCommands: result?.availableCommands ?? [],
    };
  }
  return result;
}

function onChildMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (typeof message.method === 'string') {
    if (message.id === undefined) {
      if (message.method === 'session/update') {
        const params = message.params ?? {};
        if (params.update?.sessionUpdate === 'config_option_update' && Array.isArray(params.update.configOptions)) {
          configBySession.set(params.sessionId, params.update.configOptions);
        }
        const update = translateUpdate(params.update);
        if (!update) return;
        send({ jsonrpc: '2.0', method: 'session/update', params: { ...params, update } });
        return;
      }
      if (message.method === 'opencode/session/child_update') {
        const e = message.params ?? {};
        const parent = typeof e.rootSessionId === 'string' ? e.rootSessionId : undefined;
        const child = typeof e.childSessionId === 'string' ? e.childSessionId : undefined;
        if (!parent || !child) return;
        if (e.type === 'status') {
          const status = e.status;
          const state =
            status === 'completed' || status === 'failed' || status === 'interrupted'
              ? { state: 'idle', stopReason: status === 'interrupted' ? 'cancelled' : 'end_turn' }
              : { state: 'running' };
          send({
            jsonrpc: '2.0',
            method: 'session/update',
            params: {
              sessionId: parent,
              update: {
                sessionUpdate: 'subagent_update',
                sessionId: child,
                ...(typeof e.title === 'string' ? { title: e.title } : {}),
                ...(typeof e.prompt === 'string' ? { description: e.prompt } : {}),
                state,
              },
            },
          });
          return;
        }
        if (e.type === 'update' && e.update) {
          const update = translateUpdate(e.update);
          if (update) {
            send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: child, update } });
          }
          return;
        }
        return;
      }
      log(`ignoring agent notification ${message.method}`);
      return;
    }
    const proxyId = `proxy-${++nextProxyId}`;
    childRequests.set(message.id, proxyId);
    childByProxy.set(proxyId, message.id);
    if (message.method === 'session/request_permission') {
      const p = message.params ?? {};
      const toolCall = p.toolCall ?? {};
      send({
        jsonrpc: '2.0',
        id: proxyId,
        method: 'session/request_permission',
        params: {
          sessionId: p.sessionId,
          title: toolCall.title ?? 'Permission required',
          ...(toolCall.description ? { description: toolCall.description } : {}),
          subject: { type: 'tool_call', toolCall },
          options: p.options ?? [],
          ...(p._meta ? { _meta: p._meta } : {}),
        },
      });
      return;
    }
    if (message.method === 'elicitation/create') {
      const p = message.params ?? {};
      send({
        jsonrpc: '2.0',
        id: proxyId,
        method: 'elicitation/create',
        params: { ...p, mode: p.mode ?? 'form' },
      });
      return;
    }
    log(`refusing unknown agent request ${message.method}`);
    toChild({
      jsonrpc: '2.0',
      id: message.id,
      error: { code: -32601, message: `proxy does not implement ${message.method}` },
    });
    return;
  }
  // Response from the v1 fixture.
  if (message.id !== undefined && childPrompts.has(message.id)) {
    const sessionId = childPrompts.get(message.id);
    childPrompts.delete(message.id);
    if (message.error) {
      log(`prompt failed: ${JSON.stringify(message.error)}`);
      send({
        jsonrpc: '2.0',
        method: 'session/update',
        params: { sessionId, update: { sessionUpdate: 'state_update', state: 'idle', stopReason: 'cancelled' } },
      });
      return;
    }
    send({
      jsonrpc: '2.0',
      method: 'session/update',
      params: {
        sessionId,
        update: {
          sessionUpdate: 'state_update',
          state: 'idle',
          stopReason: message.result?.stopReason ?? 'end_turn',
        },
      },
    });
    return;
  }
  const bridgeId = message.id === undefined ? undefined : clientByChild.get(message.id);
  if (bridgeId === undefined) return;
  const { method, sessionId: requestSessionId } = clientRequests.get(bridgeId) ?? {};
  clientByChild.delete(message.id);
  clientRequests.delete(bridgeId);
  if (method === 'session/resume') {
    // v2 requires a current-state snapshot before the response.
    send({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { sessionId: message.result?.sessionId ?? '', update: { sessionUpdate: 'state_update', state: 'idle' } },
    });
  }
  send({
    jsonrpc: '2.0',
    id: bridgeId,
    ...(message.error ? { error: message.error } : { result: translateBridgeResult(method, message.result, requestSessionId) }),
  });
}

function onBridgeMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (typeof message.method === 'string') {
    if (message.id === undefined) {
      if (message.method === 'session/cancel') {
        toChild({ jsonrpc: '2.0', method: 'session/cancel', params: message.params });
        return;
      }
      log(`ignoring client notification ${message.method}`);
      return;
    }
    const childId = `p-${++nextChildId}`;
    clientRequests.set(message.id, { childId, method: message.method, ...(message.params?.sessionId ? { sessionId: message.params.sessionId } : {}) });
    clientByChild.set(childId, message.id);
    switch (message.method) {
      case 'initialize': {
        const caps = message.params?.capabilities ?? {};
        toChild({
          jsonrpc: '2.0',
          id: childId,
          method: 'initialize',
          params: {
            protocolVersion: 1,
            clientCapabilities: {
              ...(caps.elicitation ? { elicitation: caps.elicitation } : {}),
            },
          },
        });
        return;
      }
      case 'session/resume':
        toChild({
          jsonrpc: '2.0',
          id: childId,
          method: 'session/load',
          params: {
            sessionId: message.params?.sessionId,
            cwd: message.params?.cwd,
            mcpServers: message.params?.mcpServers ?? [],
          },
        });
        return;
      case 'session/set_config_option': {
        const { type: _type, ...rest } = message.params ?? {};
        toChild({ jsonrpc: '2.0', id: childId, method: message.method, params: rest });
        return;
      }
      case 'session/prompt': {
        const messageId = `proxy-user-${++nextUserMessage}`;
        send({ jsonrpc: '2.0', id: message.id, result: { messageId } });
        childPrompts.set(childId, message.params?.sessionId);
        send({
          jsonrpc: '2.0',
          method: 'session/update',
          params: { sessionId: message.params?.sessionId, update: { sessionUpdate: 'state_update', state: 'running' } },
        });
        toChild({ jsonrpc: '2.0', id: childId, method: 'session/prompt', params: message.params });
        return;
      }
      default:
        toChild({ jsonrpc: '2.0', id: childId, method: message.method, params: message.params });
        return;
    }
  }
  // Response from the bridge to a request this proxy forwarded from the v1 fixture.
  if (message.id === undefined || !childByProxy.has(message.id)) return;
  const childId = childByProxy.get(message.id);
  childByProxy.delete(message.id);
  if (message.error) {
    toChild({ jsonrpc: '2.0', id: childId, error: message.error });
  } else {
    toChild({ jsonrpc: '2.0', id: childId, result: message.result });
  }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  try { onBridgeMessage(JSON.parse(line)); } catch (error) { log(`bad bridge frame: ${String(error)}`); }
});
readline.createInterface({ input: child.stdout }).on('line', (line) => {
  try { onChildMessage(JSON.parse(line)); } catch (error) { log(`bad agent frame: ${String(error)}`); }
});

child.on('exit', (code, signal) => {
  log(`v1 fixture exited code=${String(code)} signal=${String(signal)}`);
  process.exit(code ?? 1);
});
child.on('error', (error) => {
  log(`v1 fixture failed: ${error.message}`);
  process.exit(1);
});
