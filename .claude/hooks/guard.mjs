// PreToolUse guard: secrets, dangerous shell and git commands, reads of
// dependencies, and edits to the guard's own configuration.
// Failure policy: an internal error or an unexpected payload answers "ask",
// so the user decides; it never silently allows or blocks everything.
// If node itself can't start, Claude Code fails open: the permission rules in
// settings.json repeat the most important limits for that case.
// Limits: command checks are lexical (lib/shell.mjs). They see through quotes,
// chains, pipes, substitutions and nested shells, but not through variables,
// aliases, eval, or a script file written first and run later. The secret
// scan uses high-confidence patterns; it is not a full secret scanner.
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { evaluateCommand, evaluateRead, evaluateWrite } from './lib/policy.mjs';

const emit = (decision, reason) => {
  if (decision === 'allow') return; // no objection: normal permission rules apply
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } }),
  );
};

/** Repo root: CLAUDE_PROJECT_DIR when set, else the nearest folder above `from` with a .git entry. */
function findRepoRoot(from) {
  const env = process.env.CLAUDE_PROJECT_DIR;
  if (env && existsSync(path.join(env, '.git'))) return path.resolve(env);
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, '.git'))) return dir;
    if (path.dirname(dir) === dir) throw new Error(`no git repository found above ${from}`);
  }
}

/** Current branch from .git/HEAD (a worktree's .git is a file pointing at its git dir); null when detached. */
function currentBranch(root) {
  let gitDir = path.join(root, '.git');
  if (statSync(gitDir).isFile()) {
    const m = readFileSync(gitDir, 'utf8').match(/^gitdir:\s*(.+)$/m);
    if (!m) return null;
    gitDir = path.resolve(root, m[1].trim());
  }
  const m = readFileSync(path.join(gitDir, 'HEAD'), 'utf8')
    .trim()
    .match(/^ref: refs\/heads\/(.+)$/);
  return m ? m[1] : null;
}

const need = (cond, what) => {
  if (!cond) throw new Error(`unexpected hook payload: ${what}`);
};
const isStr = (v) => typeof v === 'string';

function evaluate(input) {
  need(input && typeof input === 'object', 'not a JSON object');
  need(isStr(input.cwd) && isStr(input.tool_name), 'cwd or tool_name is missing');
  const t = input.tool_input;
  need(t && typeof t === 'object', 'tool_input is missing');
  const root = findRepoRoot(input.cwd);
  switch (input.tool_name) {
    case 'Bash':
    case 'PowerShell':
      need(isStr(t.command), 'tool_input.command is missing');
      return evaluateCommand(t.command, {
        dialect: input.tool_name === 'PowerShell' ? 'powershell' : 'bash',
        root,
        cwd: input.cwd,
        branch: currentBranch(root),
      });
    case 'Read':
      need(isStr(t.file_path), 'tool_input.file_path is missing');
      return evaluateRead(t.file_path);
    case 'Grep':
    case 'Glob':
      return evaluateRead(t.path, t.glob, input.tool_name === 'Glob' ? t.pattern : undefined);
    case 'Write':
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit': {
      const file = t.file_path ?? t.notebook_path;
      need(isStr(file), 'tool_input.file_path is missing');
      const content =
        input.tool_name === 'Write'
          ? t.content
          : input.tool_name === 'Edit'
            ? t.new_string
            : input.tool_name === 'MultiEdit'
              ? (t.edits ?? []).map((e) => e.new_string ?? '').join('\n')
              : t.new_source;
      return evaluateWrite(file, content ?? '', { root });
    }
    default:
      return null; // tools this guard does not cover
  }
}

try {
  const v = evaluate(JSON.parse(readFileSync(0, 'utf8')));
  if (v) emit(v.decision, v.reasons.join(' '));
} catch (err) {
  process.stderr.write(`[guard] ${err.message}\n`);
  try {
    emit('ask', `The guard could not check this call (${err.message}). Approve only if you are sure it is safe.`);
  } catch {
    process.exitCode = 2; // could not even answer: exit 2 blocks the call
  }
}
