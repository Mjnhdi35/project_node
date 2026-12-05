// Policy used by the PreToolUse guard. Pure functions: given a tool call and
// context, return { decision: 'allow' | 'ask' | 'deny', reasons }.
// 'allow' only means "this guard has no objection": the hook then prints
// nothing, so Claude Code's normal permission rules still apply.
import path from 'node:path';
import { allCommands, ParseError, programName } from './shell.mjs';
import { isSecretFile, scanText } from './secrets.mjs';

export const PROTECTED_BRANCHES = ['develop', 'main'];

const RANK = { allow: 0, ask: 1, deny: 2 };
const verdict = () => {
  const v = { decision: 'allow', reasons: [] };
  v.add = (decision, reason) => {
    if (RANK[decision] > RANK[v.decision]) v.decision = decision;
    if (decision !== 'allow') v.reasons.push(`${decision === 'deny' ? 'Blocked' : 'Needs confirmation'}: ${reason}`);
  };
  return v;
};

const toPosix = (p) => String(p).replaceAll('\\', '/');

/** Path of `file` relative to `root`, posix form; null when outside root. */
export function relToRoot(root, file) {
  const rel = path.relative(root, path.resolve(root, file));
  if (rel === '') return '';
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return toPosix(rel);
}

// Dependencies and build output: reading them wastes context. Next's own docs are the exception.
const DEPS_ALLOWED = /node_modules\/next\/dist\/docs(\/|$)/;
const DEPS_PATH = /(^|\/)(node_modules|dist)(\/|$)/;
const isDepsPath = (p) => typeof p === 'string' && p !== '' && !DEPS_ALLOWED.test(toPosix(p)) && DEPS_PATH.test(toPosix(p));
const DEPS_REASON =
  'reading node_modules/ or dist/ (only node_modules/next/dist/docs/ is allowed); read the workspace source, the package docs, or use `yarn why <pkg>`';

// The guard and the settings that load it: an edit here changes what Claude is allowed to do.
const SELF_CONFIG = /^\.claude\/(settings(\.local)?\.json$|hooks\/)/;

const READERS = new Set(['cat', 'type', 'head', 'tail', 'less', 'more', 'get-content', 'gc', 'bat', 'nl', 'strings', 'xxd', 'od', 'copy', 'cp', 'scp', 'base64', 'certutil', 'select-string', 'sls', 'grep', 'rg', 'awk', 'sed']);
const LISTERS = new Set([...READERS, 'egrep', 'ag', 'find', 'ls', 'dir', 'tree', 'du', 'wc', 'get-childitem', 'gci']);
const PATTERN_FIRST = new Set(['grep', 'egrep', 'rg', 'ag', 'select-string', 'sls']);
// Flags whose next argument is a pattern or a name filter, not a path, per program.
const GREP_FLAGS = ['-e', '--exclude', '--exclude-dir', '--include'];
const VALUE_FLAGS = {
  find: ['-name', '-iname', '-path', '-ipath', '-regex', '-iregex', '-wholename'],
  grep: GREP_FLAGS,
  egrep: GREP_FLAGS,
  rg: ['-e', '-g', '--glob', '--iglob', '-t', '--type'],
  ag: ['-G', '--ignore'],
  sed: ['-e'],
  'select-string': ['-pattern'],
  sls: ['-pattern'],
};
const DOWNLOADERS = new Set(['curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod']);
const INTERPRETERS = new Set(['sh', 'bash', 'zsh', 'iex', 'invoke-expression', 'python', 'python3', 'node', 'pwsh', 'powershell']);
const RM = new Set(['rm', 'rmdir', 'remove-item', 'ri', 'del', 'erase', 'rd']);

function gitSub(argv) {
  let i = 1;
  while (i < argv.length && argv[i].startsWith('-')) {
    if (['-c', '-C', '--git-dir', '--work-tree', '--namespace'].includes(argv[i])) i++;
    i++;
  }
  return { sub: argv[i], args: argv.slice(i + 1) };
}

const has = (args, ...flags) => args.some((a) => flags.some((f) => (f.endsWith('=') ? a.startsWith(f) : a === f)));
const shortFlag = (args, letter) => args.some((a) => /^-[a-zA-Z]+$/.test(a) && a.includes(letter));

/** Path arguments of a read or list command: skips flags, a grep pattern, and name filters such as `find -path`. */
function pathArgs(prog, args) {
  const paths = [];
  const valueFlags = VALUE_FLAGS[prog] ?? [];
  let patternSeen = !PATTERN_FIRST.has(prog);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (valueFlags.includes(prog === 'select-string' || prog === 'sls' ? a.toLowerCase() : a)) {
      if (a === '-e' || a.toLowerCase() === '-pattern') patternSeen = true;
      i++;
      continue;
    }
    if (a.startsWith('-')) continue;
    if (!patternSeen) {
      patternSeen = true;
      continue;
    }
    paths.push(a);
  }
  return paths;
}

function checkGit(argv, ctx, v) {
  const { sub, args } = gitSub(argv);
  const prot = ctx.protectedBranches ?? PROTECTED_BRANCHES;
  const onProtected = ctx.branch && prot.includes(ctx.branch);
  if (has(args, '--no-verify') || (sub === 'commit' && shortFlag(args, 'n') && !has(args, '--dry-run')))
    v.add('deny', 'skipping git hooks (--no-verify) is not allowed');
  switch (sub) {
    case 'push': {
      if (has(args, '--mirror')) v.add('deny', 'git push --mirror');
      const force = has(args, '--force', '-f', '--force-with-lease', '--force-with-lease=', '--force-if-includes') || shortFlag(args, 'f');
      const del = has(args, '--delete', '-d');
      const positional = args.filter((a) => !a.startsWith('-'));
      const refspecs = positional.slice(1);
      const targets = refspecs.length
        ? refspecs.map((r) => r.replace(/^\+/, '').split(':').pop().replace(/^refs\/heads\//, ''))
        : [ctx.branch];
      const plusForce = refspecs.some((r) => r.startsWith('+'));
      const deleting = del || refspecs.some((r) => r.startsWith(':'));
      for (const t of targets) {
        if (!prot.includes(t)) continue;
        if (force || plusForce) v.add('deny', `force-pushing ${t} bypasses branch protection`);
        else if (deleting) v.add('deny', `deleting ${t}`);
        else if (t === 'main' && refspecs.some((r) => /^origin\/develop:(refs\/heads\/)?main$/.test(r)))
          v.add('ask', 'release: fast-forwarding main to develop');
        else v.add('deny', `pushing directly to ${t}; changes reach ${t} through a pull request`);
      }
      break;
    }
    case 'commit':
      if (onProtected) v.add('deny', `committing on ${ctx.branch}; create a feature branch first`);
      break;
    case 'rebase':
    case 'merge':
      if (onProtected && !has(args, '--abort', '--continue')) v.add('deny', `${sub} on ${ctx.branch}`);
      break;
    case 'reset':
      if (has(args, '--hard', '--merge', '--keep')) v.add('ask', 'git reset --hard discards uncommitted work');
      break;
    case 'clean':
      if (shortFlag(args, 'f') || has(args, '--force')) v.add('ask', 'git clean -f deletes untracked files');
      break;
    case 'checkout':
    case 'restore':
      if (has(args, '-f', '--force') || args.some((a) => a === '.' || a === ':/' || a === '*'))
        v.add('ask', `git ${sub} over the whole tree discards changes`);
      break;
    case 'branch':
      if (has(args, '-D', '-d', '--delete', '-M', '-m', '--move') && args.some((a) => prot.includes(a)))
        v.add('deny', 'deleting or renaming a protected branch');
      break;
    case 'stash':
      if (['drop', 'clear'].includes(args[0])) v.add('ask', `git stash ${args[0]} deletes stashed work`);
      break;
    case 'add':
      if (has(args, '-A', '--all', '.', '-u', '--update') || args.includes('*'))
        v.add('ask', 'stage files by name (git rule); `git add -A`/`.` can stage secrets or build output');
      for (const a of args) if (!a.startsWith('-') && isSecretFile(a)) v.add('deny', `staging secret file ${a}`);
      break;
    case 'config':
      if (has(args, '--global', '--system') || args.some((a) => /^core\.hookspath$/i.test(a)))
        v.add('ask', 'changing global git config or the hooks path');
      break;
    case 'filter-branch':
    case 'filter-repo':
    case 'update-ref':
      v.add('ask', `git ${sub} rewrites refs or history`);
      break;
    default:
  }
}

function checkGh(argv, v) {
  const [, group, action] = argv.map((a) => a.toLowerCase());
  const args = argv.slice(3);
  if (group === 'pr' && action === 'merge') {
    if (has(args, '--auto')) v.add('deny', 'auto-merge is never enabled by the agent');
    if (has(args, '--admin')) v.add('deny', '--admin bypasses branch protection');
    v.add('ask', 'merging a pull request');
  }
  if (group === 'repo' && ['delete', 'archive', 'rename'].includes(action)) v.add('deny', `gh repo ${action}`);
  if (group === 'api') {
    const mi = argv.findIndex((a) => a === '-X' || a === '--method' || a.startsWith('--method='));
    const method =
      mi < 0
        ? has(argv, '-f', '-F', '--field', '--raw-field', '--input')
          ? 'POST'
          : 'GET'
        : (argv[mi].includes('=') ? argv[mi].split('=')[1] : (argv[mi + 1] ?? '')).toUpperCase();
    const endpoint = argv.slice(2).find((a) => !a.startsWith('-') && a.includes('/')) ?? '';
    if (method !== 'GET' && /protection|rulesets|\/merge$|auto-merge|enforce_admins|required_status_checks/.test(endpoint))
      v.add('deny', `changing branch protection, rulesets or merge state via the API (${method} ${endpoint})`);
    else if (method !== 'GET') v.add('ask', `mutating GitHub API call ${method} ${endpoint}`);
  }
  if (group === 'ruleset' && !['list', 'view', 'check', 'ls'].includes(action)) v.add('deny', 'changing rulesets');
}

function dangerousRemoval(argv, ctx, v) {
  const prog = programName(argv[0]);
  const args = argv.slice(1);
  const recursive =
    prog === 'rm'
      ? args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive')
      : prog === 'rmdir' || prog === 'rd'
        ? true
        : has(
            args.map((a) => a.toLowerCase()),
            '-recurse',
            '-r',
            '/s',
          );
  if (!recursive) return;
  for (const t of args.filter((a) => !a.startsWith('-') && !a.startsWith('/'))) {
    const raw = t.replace(/^['"]|['"]$/g, '');
    if (/^(~|\$HOME|\$env:USERPROFILE|%USERPROFILE%|\*|\.\*|[A-Za-z]:[\\/]?|\/)$/i.test(raw)) {
      v.add('deny', `recursive delete of ${raw}`);
      continue;
    }
    if (/^[$%]/.test(raw)) {
      v.add('ask', `recursive delete of a variable path ${raw}`);
      continue;
    }
    const abs = path.resolve(ctx.cwd ?? ctx.root, raw);
    const rel = relToRoot(ctx.root, abs);
    const up = path.relative(abs, path.resolve(ctx.root));
    const rootInsideTarget = !up.startsWith('..') && !path.isAbsolute(up);
    if (rel === '' || (rel === null && rootInsideTarget)) v.add('deny', `recursive delete of the repository or a parent of it (${raw})`);
    else if (rel === '.git' || rel?.startsWith('.git/')) v.add('deny', 'deleting .git');
  }
  if (prog === 'rm' && args.includes('/')) v.add('deny', 'recursive delete of /');
}

/** Evaluate a Bash or PowerShell command line. ctx: { dialect, root, cwd, branch, protectedBranches } */
export function evaluateCommand(command, { dialect = 'bash', ...ctx } = {}) {
  const v = verdict();
  let cmds;
  try {
    cmds = allCommands(command, { dialect });
  } catch (err) {
    if (err instanceof ParseError) {
      v.add('ask', `the guard could not parse this command (${err.message}), so it could not check it`);
      return v;
    }
    throw err;
  }
  const progs = cmds.map((c) => programName(c.argv[0] ?? ''));
  if (cmds.some((c) => c.encoded)) v.add('deny', 'encoded PowerShell commands cannot be checked');
  if (progs.some((p) => DOWNLOADERS.has(p)) && progs.some((p) => INTERPRETERS.has(p)) && /\|/.test(command))
    v.add('deny', 'piping a download into an interpreter');
  for (const { argv, redirects } of cmds) {
    if (!argv.length && !redirects.length) continue;
    const prog = programName(argv[0] ?? '');
    const args = argv.slice(1);
    // secrets
    if (READERS.has(prog) && args.some((a) => isSecretFile(a))) v.add('deny', 'reading a secret file (.env, keys)');
    if (redirects.some((r) => isSecretFile(r))) v.add('deny', 'writing a secret file through a redirect');
    if (ctx.root && redirects.some((r) => SELF_CONFIG.test(relToRoot(ctx.root, path.resolve(ctx.cwd ?? ctx.root, r)) ?? '')))
      v.add('ask', 'writing the guard hooks or Claude settings through a redirect');
    // dependencies and build output
    if (LISTERS.has(prog) && pathArgs(prog, args).some(isDepsPath)) v.add('deny', DEPS_REASON);
    // package manager policy
    if (['npm', 'pnpm', 'npx', 'pnpx'].includes(prog)) v.add('deny', `${prog} is not used in this repo; use yarn`);
    if ((prog === 'yarn' && args[0] === 'npm' && args[1] === 'publish') || (prog === 'yarn' && args[0] === 'publish'))
      v.add('deny', 'publishing packages');
    if (prog === 'git') checkGit(argv, ctx, v);
    if (prog === 'gh') checkGh(argv, v);
    if (RM.has(prog)) dangerousRemoval(argv, ctx, v);
    if (prog === 'iex' || prog === 'invoke-expression') v.add('ask', 'Invoke-Expression runs a string as code');
    if (
      prog === 'docker' &&
      ((args.includes('compose') && args.includes('down') && has(args, '-v', '--volumes')) ||
        (args[0] === 'volume' && ['rm', 'prune'].includes(args[1])) ||
        (args[0] === 'system' && args[1] === 'prune'))
    )
      v.add('ask', 'deleting Docker volumes loses local database data');
    if (prog === 'chmod' && args.includes('777')) v.add('ask', 'chmod 777');
  }
  return v;
}

/** Evaluate Read/Grep/Glob of paths (a path, a glob pattern or both). */
export function evaluateRead(...paths) {
  const v = verdict();
  for (const p of paths) {
    if (!p) continue;
    if (isSecretFile(p)) v.add('deny', `reading secret file ${path.basename(p)}; use .env.example for variable names`);
    if (isDepsPath(p)) v.add('deny', DEPS_REASON);
  }
  return v;
}

/** Evaluate a file write (Write/Edit/MultiEdit/NotebookEdit). ctx: { root } */
export function evaluateWrite(file, content, { root }) {
  const v = verdict();
  if (isSecretFile(file)) v.add('deny', `writing secret file ${path.basename(file)}; real values live only in the user's .env`);
  for (const f of scanText(content ?? '').slice(0, 3)) v.add('deny', `possible secret (${f.rule}) at line ${f.line}: ${f.preview}`);
  const rel = relToRoot(root, file);
  if (rel !== null && SELF_CONFIG.test(rel)) v.add('ask', `${rel} configures the guard or Claude's permissions`);
  return v;
}
