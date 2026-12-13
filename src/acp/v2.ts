/**
 * ACP v2 compatibility layer.
 *
 * ACP v2 is a Preview. Its transport and JSON-RPC envelope are the same as v1, but its session
 * updates are upserts and its prompt response acknowledges insertion rather than ending the turn.
 * The rest of this bridge was written against v1's event model, so this module normalises the v2
 * surface to the v1-shaped `session/update` objects the translator already understands. Keeping the
 * conversion here means v1 stays byte-identical while v2 can be opted into per connection.
 */
import type { ElicitationRequest, SessionUpdate } from './types.js';

export const ACP_V2 = 2;

export interface V2InitializeResponse {
  protocolVersion?: number;
  info?: { name?: string; title?: string; version?: string };
  capabilities?: {
    session?: {
      prompt?: { image?: unknown; audio?: unknown; embeddedContext?: unknown } | null;
      delete?: unknown;
      additionalDirectories?: unknown;
      [key: string]: unknown;
    } | null;
    [key: string]: unknown;
  };
  authMethods?: unknown[];
}

export interface V2SessionResponse {
  sessionId?: string;
  configOptions?: unknown[];
  availableCommands?: unknown[];
  [key: string]: unknown;
}

/** Convert one v2 `session/update` to a v1-shaped update, or undefined for an unsupported one. */
export function v2UpdateToV1(update: Record<string, unknown>): SessionUpdate | undefined {
  const kind = update['sessionUpdate'];
  switch (kind) {
    case 'agent_message_chunk':
    case 'agent_thought_chunk':
    case 'user_message_chunk':
      return update as SessionUpdate;
    case 'tool_call_update': {
      // v2 uses the same toolCallId/status/content fields; `paused` has no v1 equivalent, and the
      // translator's status map already treats unknown statuses conservatively.
      return { ...update, sessionUpdate: 'tool_call_update' } as SessionUpdate;
    }
    case 'tool_call_content_chunk': {
      if (typeof update['toolCallId'] !== 'string' || update['content'] === undefined) return undefined;
      return {
        sessionUpdate: 'tool_call_update',
        toolCallId: update['toolCallId'],
        content: [update['content']],
      } as SessionUpdate;
    }
    case 'plan_update': {
      const plan = update['plan'];
      if (!plan || typeof plan !== 'object') return undefined;
      const p = plan as { type?: unknown; entries?: unknown; content?: unknown };
      if (p.type === 'items' && Array.isArray(p.entries)) {
        return { sessionUpdate: 'plan', entries: p.entries } as SessionUpdate;
      }
      if (p.type === 'markdown' && typeof p.content === 'string') {
        return {
          sessionUpdate: 'plan',
          entries: [{ content: p.content, status: 'pending', priority: 'medium' }],
        } as SessionUpdate;
      }
      return undefined;
    }
    case 'session_info_update':
    case 'config_option_update':
    case 'available_commands_update':
    case 'usage_update':
      return update as SessionUpdate;
    case 'agent_message':
    case 'agent_thought':
      // Upserts duplicate the chunks in the common streaming path; the chunks are authoritative
      // for the v1 translator. A v2 agent that sends only the upsert still gets the final content
      // through the next idle transition, but we do not invent a second transcript row.
      return undefined;
    case 'state_update':
    case 'replay_complete':
    case 'notice':
    case 'compaction_update':
    case 'compaction_summary_chunk':
    case 'subagent_update':
    case 'session_message':
    case 'session_message_chunk':
    case 'terminal_update':
    case 'terminal_output_chunk':
    case 'plan_removed':
      return undefined;
    default:
      return undefined;
  }
}

/** v1 permission shape consumed by `AcpClient.answerPermission`. */
export function v2PermissionToV1(input: Record<string, unknown>): Record<string, unknown> {
  const subject = input['subject'];
  let toolCall: unknown = input['toolCall'];
  if (!toolCall && subject && typeof subject === 'object') {
    const s = subject as Record<string, unknown>;
    if (s['type'] === 'tool_call' && s['toolCall'] && typeof s['toolCall'] === 'object') {
      toolCall = s['toolCall'];
    } else if (s['type'] === 'command') {
      toolCall = {
        toolCallId: s['toolCallId'],
        title: s['command'],
        kind: 'execute',
        rawInput: { command: s['command'] },
      };
    }
  }
  return {
    sessionId: input['sessionId'],
    ...(toolCall ? { toolCall } : {}),
    ...(Array.isArray(input['options']) ? { options: input['options'] } : {}),
    title: input['title'],
    description: input['description'],
    _meta: input['_meta'],
  };
}

/** v1 elicitation shape consumed by `AcpClient.answerElicitation`. */
export function v2ElicitationToV1(input: Record<string, unknown>): ElicitationRequest {
  return {
    sessionId: input['sessionId'],
    toolCallId: input['toolCallId'],
    requestId: input['requestId'],
    mode: input['mode'],
    message: input['message'],
    requestedSchema: input['requestedSchema'],
    _meta: input['_meta'],
  } as ElicitationRequest;
}
