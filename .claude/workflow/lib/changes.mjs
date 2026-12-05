// What a branch changed: files that differ from the merge base with the
// configured base branch, plus untracked files, and a fingerprint of their
// content. Gate runs and reviews record the fingerprint, so a later edit
// makes them stale.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson, git, sha256, toPosix } from './util.mjs';

export function mergeBase(root, base) {
  const mb = git(root, ['merge-base', base, 'HEAD'], { allowFail: true });
  return mb || git(root, ['rev-parse', 'HEAD'], { allowFail: true });
}

/** Sorted posix paths changed since merge-base(base, HEAD), including uncommitted and untracked files. */
export function changedFiles(root, base) {
  const mb = mergeBase(root, base);
  const set = new Set();
  const add = (out) => out && out.split('\0').filter(Boolean).forEach((f) => set.add(toPosix(f)));
  if (mb) add(git(root, ['diff', '--name-only', '-z', '--no-renames', mb], { allowFail: true }));
  add(git(root, ['ls-files', '--others', '--exclude-standard', '-z'], { allowFail: true }));
  return [...set].sort();
}

export const fileHash = (root, rel) => {
  const abs = path.join(root, rel);
  return existsSync(abs) ? sha256(readFileSync(abs)) : 'deleted';
};

export const fingerprint = (root, files) =>
  sha256(canonicalJson(Object.fromEntries(files.map((f) => [f, fileHash(root, f)]))));

/**
 * Files the task changed: changed files minus the task's own folder, the
 * workflow's local state, and paths that were already dirty when the task
 * started and still have the same content.
 */
export function taskChanges(root, state, base) {
  const own = toPosix(path.relative(root, state.dir)) + '/';
  return changedFiles(root, base).filter((f) => {
    if (f.startsWith(own)) return false;
    if (f.startsWith('.claude/workflow/tasks/.') || f.startsWith('.claude/workflow/.runs/')) return false;
    const b = state.baseline?.[f];
    return !(b && b === fileHash(root, f));
  });
}
