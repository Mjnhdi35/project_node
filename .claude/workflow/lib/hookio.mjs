// Hook I/O: read the event from stdin, validate it against the schema Claude
// Code actually sends (captured from a live session, see test/fixtures), and
// write responses in the documented JSON shapes.
import { readFileSync } from 'node:fs';

const str = (v) => typeof v === 'string';
const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const COMMON = { session_id: str, transcript_path: str, cwd: str, hook_event_name: str };
const EVENTS = {
  SessionStart: { source: str },
  UserPromptSubmit: { prompt: str },
  PreToolUse: { tool_name: str, tool_input: obj },
  PostToolUse: { tool_name: str, tool_input: obj },
  Stop: { stop_hook_active: (v) => typeof v === 'boolean' },
};
const TOOL_INPUTS = {
  Bash: { command: str },
  PowerShell: { command: str },
  Read: { file_path: str },
  Write: { file_path: str, content: str },
  Edit: { file_path: str, old_string: str, new_string: str },
  MultiEdit: { file_path: str, edits: Array.isArray },
  NotebookEdit: { notebook_path: str },
  Grep: { pattern: str },
  Glob: { pattern: str },
};

export class SchemaError extends Error {}

/** Validate a parsed payload; returns the list of problems. */
export function schemaProblems(input, expected) {
  if (!obj(input)) return ['payload is not a JSON object'];
  const problems = [];
  const check = (o, spec, where) => {
    for (const [k, test] of Object.entries(spec)) if (!test(o?.[k])) problems.push(`${where}${k} is missing or has the wrong type`);
  };
  check(input, COMMON, '');
  if (expected && input.hook_event_name !== expected) problems.push(`hook_event_name is "${input.hook_event_name}", expected "${expected}"`);
  const ev = EVENTS[input.hook_event_name];
  if (!ev) problems.push(`unknown hook event "${input.hook_event_name}"`);
  else check(input, ev, '');
  const ti = TOOL_INPUTS[input.tool_name];
  if (ev && 'tool_input' in ev && ti && obj(input.tool_input)) check(input.tool_input, ti, 'tool_input.');
  return problems;
}

export function readEvent(expected) {
  let raw;
  try {
    raw = readFileSync(0, 'utf8');
  } catch (err) {
    throw new SchemaError(`could not read stdin: ${err.message}`);
  }
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    throw new SchemaError('stdin is not valid JSON');
  }
  const problems = schemaProblems(input, expected);
  if (problems.length) throw new SchemaError(problems.join('; '));
  return input;
}

const emit = (o) => process.stdout.write(JSON.stringify(o));

export const out = {
  /** PreToolUse: deny or ask. Allow prints nothing so normal permissions still apply. */
  pre(decision, reason) {
    if (decision === 'allow') return;
    emit({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } });
  },
  /** PostToolUse: feedback Claude must act on (the tool already ran). */
  postBlock(reason) {
    emit({ decision: 'block', reason });
  },
  context(event, text, systemMessage) {
    emit({ hookSpecificOutput: { hookEventName: event, additionalContext: text }, ...(systemMessage ? { systemMessage } : {}) });
  },
  /** UserPromptSubmit: stop the prompt; the reason is shown to the user. */
  blockPrompt(reason) {
    emit({ decision: 'block', reason });
  },
  /** Stop: keep Claude working and give it the reason. */
  blockStop(reason) {
    emit({ decision: 'block', reason });
  },
  /** A message shown to the user, without changing behaviour. */
  notice(text) {
    emit({ systemMessage: text });
  },
};

/**
 * Run a hook body with an explicit failure policy. Errors are never swallowed:
 * `onError(err)` decides the safe response and the error also goes to stderr.
 */
export async function runHook(body, onError) {
  // exitCode instead of process.exit(): exiting early can drop buffered stdout on pipes
  try {
    await body();
    process.exitCode = 0;
  } catch (err) {
    process.stderr.write(`[workflow hook] ${err instanceof SchemaError ? 'unexpected event schema' : 'error'}: ${err.message}\n`);
    try {
      onError(err);
      process.exitCode = 0;
    } catch {
      process.exitCode = 2; // could not even emit the safe response: exit 2 blocks where blocking is possible
    }
  }
}
