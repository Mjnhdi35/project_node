#!/usr/bin/env node
// PR preparation for a task.
//   node .claude/workflow/bin/pr.mjs [id] [--preview]
// Checks the GitHub CLI and repository state (read-only commands only), writes
// tasks/<id>/pr.md with the title and body, and prints the commands that would
// push and open the PR. It never pushes, opens, edits or merges anything: those
// commands run only when the user asks, and Claude Code asks for confirmation.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildPr } from '../lib/pr.mjs';
import { blockers } from '../lib/stages.mjs';
import { getActive, loadState } from '../lib/task.mjs';
import { currentBranch, findRepoRoot, git, loadConfig } from '../lib/util.mjs';

const root = findRepoRoot();
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const id = args.find((a) => !a.startsWith('--')) ?? getActive(root);

function gh(argv) {
  try {
    return { ok: true, out: execFileSync('gh', argv, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() };
  } catch (err) {
    return { ok: false, out: String(err.stderr || err.stdout || err.message).trim(), missing: err.code === 'ENOENT' };
  }
}

function preflight() {
  const cfg = loadConfig(root);
  const base = (cfg.base ?? 'origin/develop').replace(/^origin\//, '');
  const items = [];
  const add = (ok, label, detail) => items.push({ ok, label, detail });
  const v = gh(['--version']);
  add(v.ok, 'GitHub CLI installed', v.ok ? v.out.split('\n')[0] : v.missing ? 'gh not found: install https://cli.github.com' : v.out);
  if (v.ok) {
    const auth = gh(['auth', 'status']);
    const scopes = auth.out.match(/Token scopes: (.+)/)?.[1] ?? 'unknown';
    add(auth.ok, 'gh authenticated', auth.ok ? `scopes ${scopes}` : 'run `gh auth login` (needs the repo scope)');
    if (auth.ok && !/'repo'/.test(scopes)) add(false, 'token has the repo scope', `scopes are ${scopes}; run gh auth refresh -s repo`);
    const repo = gh(['repo', 'view', '--json', 'nameWithOwner,defaultBranchRef,viewerPermission,squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed,deleteBranchOnMerge']);
    if (repo.ok) {
      const r = JSON.parse(repo.out);
      add(true, 'repository', `${r.nameWithOwner}, default branch ${r.defaultBranchRef?.name}`);
      add(['ADMIN', 'MAINTAIN', 'WRITE'].includes(r.viewerPermission), 'permission to push and open PRs', `viewerPermission ${r.viewerPermission}`);
      add(r.squashMergeAllowed, 'squash merge enabled (repo policy)', `squash ${r.squashMergeAllowed}, merge commit ${r.mergeCommitAllowed}, rebase ${r.rebaseMergeAllowed}`);
    } else add(false, 'repository reachable', repo.out);
    const rules = gh(['ruleset', 'list']);
    add(rules.ok, 'rulesets readable', rules.ok ? rules.out.split('\n').filter(Boolean).length + ' line(s)' : `cannot read rulesets: ${rules.out.split('\n')[0]}`);
  }
  const branch = currentBranch(root);
  add(Boolean(branch) && !(cfg.protectedBranches ?? []).includes(branch), 'on a feature branch', branch ?? 'detached HEAD');
  git(root, ['fetch', 'origin', base], { allowFail: true });
  const contains = git(root, ['merge-base', '--is-ancestor', `origin/${base}`, 'HEAD'], { allowFail: true }) !== null;
  add(contains, `branch contains origin/${base}`, contains ? 'yes' : `rebase or merge origin/${base} first`);
  const upstream = git(root, ['rev-parse', '--abbrev-ref', '@{u}'], { allowFail: true });
  const ahead = upstream ? git(root, ['rev-list', '--count', `${upstream}..HEAD`], { allowFail: true }) : null;
  add(Boolean(upstream) && ahead === '0', 'branch pushed', upstream ? `${upstream}, ${ahead} commit(s) not pushed` : 'no upstream yet');
  const dirty = git(root, ['status', '--porcelain'], { allowFail: true });
  add(!dirty, 'working tree clean', dirty ? `${dirty.split('\n').length} uncommitted path(s)` : 'clean');
  if (v.ok && branch) {
    const prs = gh(['pr', 'list', '--head', branch, '--state', 'all', '--json', 'number,state,url']);
    if (prs.ok) {
      const list = JSON.parse(prs.out);
      add(true, 'existing PR for this branch', list.length ? list.map((p) => `#${p.number} ${p.state} ${p.url}`).join(', ') : 'none');
    }
  }
  return { items, base, branch };
}

const state = loadState(root, id);
const pf = preflight();
for (const i of pf.items) console.log(`${i.ok ? 'ok  ' : 'MISS'}  ${i.label}: ${i.detail}`);
const gate = state.stage === 'pr' || state.stage === 'done' ? [] : [`task is at stage "${state.stage}", not "pr"`, ...blockers(root, state)];
if (gate.length && !preview) {
  console.log(`\nNot generating the PR: the task is not ready.\n${gate.map((b) => `  - ${b}`).join('\n')}\nUse --preview to see the body with these blockers listed.`);
  process.exitCode = 1;
} else {
  const { title, body } = buildPr(root, state, { blockers: gate });
  const file = path.join(state.dir, 'pr.md');
  writeFileSync(file, `<!-- title: ${title} -->\n${body}`);
  console.log(`\nwrote ${path.relative(root, file)}\ntitle: ${title}`);
  const missing = pf.items.filter((i) => !i.ok);
  console.log(
    missing.length
      ? `\nBefore opening the PR, fix: ${missing.map((i) => i.label).join('; ')}`
      : '\nReady. These run only when the user asks (Claude Code asks to confirm each):',
  );
  console.log(`  git push -u origin ${pf.branch}`);
  console.log(`  gh pr create --base ${pf.base} --head ${pf.branch} --title "${title.replaceAll('"', '\\"')}" --body-file "${path.relative(root, file)}"`);
  console.log('Never: gh pr merge --auto, --admin, or pushing to the base branch.');
}
