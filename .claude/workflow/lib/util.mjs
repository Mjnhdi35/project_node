// Small shared helpers. Node built-ins only: the workflow tooling must run
// before `yarn install` and must not add dependencies to the repo.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** JSON with sorted keys, so equal objects always hash the same. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const nowIso = () => new Date().toISOString();

/** Forward slashes, no leading ./ — the form used in write sets and git output. */
export const toPosix = (p) => p.replaceAll('\\', '/').replace(/^\.\//, '');

/** Path of `abs` relative to `root`, posix form; null when outside root. */
export function relToRoot(root, abs) {
  const rel = path.relative(root, path.resolve(root, abs));
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return rel === '' ? '' : null;
  return toPosix(rel);
}

/** Glob → RegExp. Supports **, *, ? and {a,b}. Matching is case-sensitive. */
export function globToRegExp(glob) {
  let re = '';
  const g = toPosix(glob);
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        const slash = g[i + 2] === '/';
        re += slash ? '(?:.*/)?' : '.*';
        i += slash ? 2 : 1;
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const end = g.indexOf('}', i);
      if (end < 0) re += '\\{';
      else {
        re += `(?:${g
          .slice(i + 1, end)
          .split(',')
          .map((s) => s.replace(/[.+^$()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*'))
          .join('|')})`;
        i = end;
      }
    } else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

export const matchesAny = (file, globs) =>
  (globs ?? []).some((g) => globToRegExp(g).test(toPosix(file)));

/** Run git without a shell. Returns trimmed stdout; throws with stderr on failure. */
export function git(root, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    }).trimEnd();
  } catch (err) {
    if (allowFail) return null;
    const msg = String(err.stderr || err.message).trim();
    throw new Error(`git ${args.join(' ')} failed: ${msg}`);
  }
}

/** Repo root: CLAUDE_PROJECT_DIR when set, else walk up from `from` to a .git entry. */
export function findRepoRoot(from = process.cwd()) {
  const env = process.env.CLAUDE_PROJECT_DIR;
  if (env && existsSync(path.join(env, '.git'))) return path.resolve(env);
  let dir = path.resolve(from);
  for (;;) {
    if (existsSync(path.join(dir, '.git'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) throw new Error(`no git repository found above ${from}`);
    dir = up;
  }
}

/** Current branch read from .git/HEAD without spawning git (cheap, for hooks). */
export function currentBranch(root) {
  let gitDir = path.join(root, '.git');
  if (statSync(gitDir).isFile()) {
    const m = readFileSync(gitDir, 'utf8').match(/^gitdir:\s*(.+)$/m);
    if (!m) return null;
    gitDir = path.resolve(root, m[1].trim());
  }
  const head = readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
  const m = head.match(/^ref: refs\/heads\/(.+)$/);
  return m ? m[1] : null; // null = detached HEAD
}

export const readJsonFile = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));

/** Workflow config with defaults. */
export function loadConfig(root) {
  const file = path.join(root, '.claude', 'workflow', 'config.json');
  return existsSync(file) ? readJsonFile(file) : {};
}

/** True when this process was started by Claude Code (any tool call, hook or subagent). */
export const runningUnderAgent = () =>
  Boolean(process.env.CLAUDECODE || process.env.CLAUDE_CODE_ENTRYPOINT || process.env.AI_AGENT);
