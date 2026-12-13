/**
 * ACP v2 wire frames checked against the official v2 schema installed with the SDK.
 *
 * The v1 schema test proves the v1 request shape; this is the v2 side. It is deliberately
 * data-driven: the frames below mirror what `AcpClient` sends when `protocolVersion: 2`, so a
 * spelling change fails here before it reaches claude-agent-acp or codex-acp.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const SCHEMA_DIR = dirname(require.resolve('@agentclientprotocol/sdk/schema/v2/schema.json'));
const schema = JSON.parse(readFileSync(join(SCHEMA_DIR, 'schema.json'), 'utf8')) as Record<string, unknown>;
const defs = schema['$defs'] as Record<string, unknown>;
const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
ajv.addSchema({ ...schema, $id: 'acp-v2' });

function violations(name: string, frame: unknown): string[] {
  if (!(name in defs)) throw new Error(`no such ACP v2 definition: ${name}`);
  const validate = ajv.compile({ $ref: `acp-v2#/$defs/${name}`, $defs: defs });
  if (validate(frame)) return [];
  return (validate.errors ?? []).map((e) => `${e.instancePath || '<root>'} ${e.message ?? ''}`.trim());
}

const V2_REQUESTS: Record<string, unknown> = {
  InitializeRequest: {
    protocolVersion: 2,
    info: { name: 'oc-acp-client', version: '0.5.0' },
    capabilities: { elicitation: { form: {} } },
  },
  NewSessionRequest: { cwd: '/tmp', mcpServers: [] },
  ResumeSessionRequest: { sessionId: 'ses_1', cwd: '/tmp', mcpServers: [] },
  PromptRequest: {
    sessionId: 'ses_1',
    prompt: [{ type: 'text', text: 'hello' }],
  },
  SetSessionConfigOptionRequest: {
    sessionId: 'ses_1',
    configId: 'mode',
    type: 'id',
    value: 'plan',
  },
  CancelSessionNotification: { sessionId: 'ses_1' },
};

const V2_UPDATES: Record<string, unknown> = {
  'agent text chunk': {
    sessionUpdate: 'agent_message_chunk',
    messageId: 'msg_1',
    content: { type: 'text', text: 'hello' },
  },
  'idle state': { sessionUpdate: 'state_update', state: 'idle', stopReason: 'end_turn' },
  'tool update': {
    sessionUpdate: 'tool_call_update',
    toolCallId: 'tool_1',
    status: 'completed',
    title: 'echo',
    kind: 'execute',
    rawInput: { command: 'echo hi' },
  },
};

describe('the requests we send are legal ACP v2', () => {
  for (const [definition, frame] of Object.entries(V2_REQUESTS)) {
    it(`${definition} validates against #/$defs/${definition}`, () => {
      expect(violations(definition, frame)).toEqual([]);
    });
  }

  for (const [name, frame] of Object.entries(V2_UPDATES)) {
    it(`the ${name} update validates as SessionUpdate`, () => {
      expect(violations('SessionUpdate', frame)).toEqual([]);
    });
  }

  it('the v2 schema exposes the session methods and update dimensions this bridge uses', () => {
    expect(defs['SessionUpdate']).toBeDefined();
    expect(defs['AgentCapabilities']).toBeDefined();
    expect(defs['RequestPermissionRequest']).toBeDefined();
    expect(defs['CreateElicitationRequest']).toBeDefined();
    expect(Object.keys(defs).length).toBeGreaterThan(100);
  });
});
