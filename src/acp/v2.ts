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

/**
 * v2 replaced the v1 `{type:"diff", path, oldText, newText}` block with structured `changes`
 * and an optional unified `patch`. The transcript translator still renders the v1 shape, so
 * recover per-file old/new text from the patch. A diff without renderable patch text still keeps
 * its path (the card names the file) but has no body.
 */
function parseUnifiedPatch(text: unknown): Map<string, { oldText: string; newText: string }> {
  const result = new Map<string, { oldText: string; newText: string }>();
  if (typeof text !== 'string' || text.length === 0) return result;
  const lines = text.split(/\r?\n/);
  let path: string | undefined;
  let oldLines: string[] = [];
  let newLines: string[] = [];
  const flush = (): void => {
    if (path) result.set(path, { oldText: oldLines.join('\n'), newText: newLines.join('\n') });
    oldLines = [];
    newLines = [];
  };
  for (const line of lines) {
    if (line.startsWith('+++ ')) {
      flush();
      const raw = line.slice(4).trim();
      path = raw.replace(/^[ab]\//, '');
      continue;
    }
    if (!path) continue;
    if (line.startsWith('@@') || line.startsWith('---') || line.startsWith('\\')) continue;
    if (line.startsWith('diff --git')) continue;
    if (line.startsWith('+')) newLines.push(line.slice(1));
    else if (line.startsWith('-')) oldLines.push(line.slice(1));
    else if (line.startsWith(' ')) {
      oldLines.push(line.slice(1));
      newLines.push(line.slice(1));
    }
  }
  flush();
  return result;
}

function v2DiffToV1(block: Record<string, unknown>): Array<Record<string, unknown>> {
  const changes = Array.isArray(block['changes']) ? block['changes'] : [];
  const patch = block['patch'];
  const patchText =
    patch && typeof patch === 'object' && typeof (patch as { text?: unknown }).text === 'string'
      ? (patch as { text: string }).text
      : undefined;
  const fromPatch = parseUnifiedPatch(patchText);
  const out: Array<Record<string, unknown>> = [];
  for (const raw of changes) {
    if (!raw || typeof raw !== 'object') continue;
    const change = raw as Record<string, unknown>;
    if (typeof change['path'] !== 'string') continue;
    const path = change['path'];
    const parsed = fromPatch.get(path) ?? [...fromPatch.entries()].find(([key]) => path.endsWith(`/${key}`))?.[1];
    const operation = change['operation'];
    out.push({
      type: 'diff',
      path,
      oldText: operation === 'add' ? null : parsed?.oldText ?? '',
      newText: operation === 'delete' ? '' : parsed?.newText ?? '',
    });
  }
  return out;
}

function v2ContentToV1(content: unknown): unknown {
  if (!Array.isArray(content)) return content;
  const out: unknown[] = [];
  for (const item of content) {
    if (!item || typeof item !== 'object') {
      out.push(item);
      continue;
    }
    const block = item as Record<string, unknown>;
    if (block['type'] === 'diff') out.push(...v2DiffToV1(block));
    else out.push(item);
  }
  return out;
}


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
      // v2 uses the same toolCallId/status fields, but its diff content is structured differently.
      // Convert both the creation update and later updates before the v1 translator sees them.
      return {
        ...update,
        sessionUpdate: 'tool_call_update',
        ...(update['content'] !== undefined ? { content: v2ContentToV1(update['content']) } : {}),
      } as SessionUpdate;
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
