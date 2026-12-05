#!/usr/bin/env node
// Quality gates: one command for the checks a change needs.
//   node .claude/workflow/bin/gates.mjs [--task id] [--all] [--base ref] [--skip kind|id ...] [--dry-run] [--json]
//   node .claude/workflow/bin/gates.mjs detect          what was detected, nothing runs
//   node .claude/workflow/bin/gates.mjs --report <task>  print the test-report block of the task's latest run
//   node .claude/workflow/bin/gates.mjs audit-baseline   HUMAN ONLY: accept the current audit advisories
// Exit code: 0 PASS, 1 FAIL, 2 INCOMPLETE (something applicable did not run), 3 usage or internal error.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { appendEvent } from '../lib/events.mjs';
import { detectRepo, parseYarnAudit, renderGatesBlock, runGates, STATUSES } from '../lib/gates.mjs';
import { taskChanges } from '../lib/changes.mjs';
import { latestGateRun } from '../lib/stages.mjs';
import { getActive, loadState } from '../lib/task.mjs';
import { findRepoRoot, loadConfig, nowIso, runningUnderAgent, sha256 } from '../lib/util.mjs';

const root = findRepoRoot();
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const value = (f) => {
  const i = argv.indexOf(f);
  return i >= 0 ? argv[i + 1] : undefined;
};
const values = (f) => argv.flatMap((a, i) => (a === f && argv[i + 1] ? [argv[i + 1]] : []));

async function main() {
  if (argv[0] === 'detect') {
    const repo = detectRepo(root, loadConfig(root).gates);
    console.log(`package manager: ${repo.pm ? `${repo.pm.name}${repo.pm.major ? '@' + repo.pm.major : ''} (${repo.pm.source})` : 'none'}`);
    console.log(`prettier at root: ${repo.prettier}`);
    for (const p of repo.projects) {
      const checks = Object.entries(p.checks).map(([k, v]) => `${k}=${v ?? '—'}`).join(' ');
      console.log(`- ${p.name} [${p.kind}, ${p.pm.name}] ${p.dir}\n    ${checks}${p.internalDeps.length ? `\n    uses: ${p.internalDeps.join(', ')}` : ''}`);
    }
    return 0;
  }
  if (argv[0] === 'audit-baseline') return auditBaseline();
  if (flag('--report')) {
    const state = loadState(root, value('--report') ?? getActive(root));
    const g = latestGateRun(state);
    if (!g?.run) throw new Error('no gate run recorded for this task');
    console.log(renderGatesBlock(g.run, g.rec.sha256));
    return 0;
  }
  const taskId = value('--task') ?? (flag('--no-task') ? null : getActive(root));
  const state = taskId ? loadState(root, taskId) : null;
  const cfg = loadConfig(root);
  const runsDir = state ? path.join(state.dir, 'gates') : path.join(root, '.claude', 'workflow', '.runs');
  const stamp = nowIso().replace(/[-:]/g, '').replace(/\..*$/, '');
  const run = await runGates(root, {
    base: value('--base'),
    all: flag('--all'),
    skip: values('--skip'),
    dryRun: flag('--dry-run'),
    logDir: path.join(runsDir, 'logs', stamp),
    taskId,
    fingerprintFiles: state ? taskChanges(root, state, value('--base') ?? cfg.base ?? 'origin/develop') : null,
  });
  mkdirSync(runsDir, { recursive: true });
  const text = JSON.stringify(run, null, 2) + '\n';
  const file = path.join(runsDir, `${run.id}.json`);
  writeFileSync(file, text);
  if (state) appendEvent(state.dir, 'gates_recorded', 'tool:gates', { run: run.id, sha256: sha256(text), verdict: run.verdict, summary: run.summary, fingerprint: run.changes.fingerprint, head: run.git.head });
  if (flag('--json')) console.log(text);
  else {
    for (const r of run.results) {
      if (r.status === 'NOT_APPLICABLE' && !flag('--verbose')) continue;
      console.log(`${r.status.padEnd(14)} ${r.id.padEnd(40)} ${r.exitCode ?? ''}  ${r.reason ?? r.command ?? ''}`);
      if (r.status === 'FAIL' && r.evidence?.tail) console.log(r.evidence.tail.split('\n').slice(-8).map((l) => '    | ' + l).join('\n'));
    }
    console.log(`\n${STATUSES.map((s) => `${s} ${run.summary[s]}`).join('  ')}  →  ${run.verdict}`);
    console.log(`affected: ${run.changes.affected.join(', ') || 'none'}; record: ${path.relative(root, file)}`);
    console.log(`fingerprint: ${run.changes.fingerprint}`);
  }
  return { PASS: 0, FAIL: 1, INCOMPLETE: 2 }[run.verdict];
}

async function auditBaseline() {
  if (runningUnderAgent()) throw new Error('audit-baseline is human-only: run it in your own terminal');
  if (!process.stdin.isTTY) throw new Error('audit-baseline needs an interactive terminal');
  let out = '';
  try {
    out = execFileSync('yarn npm audit --all --recursive --severity high --json', { cwd: root, encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    out = String(err.stdout ?? '');
  }
  const adv = parseYarnAudit(out);
  for (const a of adv) console.log(`${a.id}  ${a.severity}  ${a.package}  ${a.issue}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const reason = (await rl.question(`Accept these ${adv.length} advisories as the baseline? Give a reason (empty = cancel): `)).trim();
  rl.close();
  if (!reason) return 3;
  const file = path.join(root, '.claude', 'workflow', 'audit-baseline.json');
  const accepted = adv.map((a) => ({ id: a.id, package: a.package, severity: a.severity }));
  writeFileSync(file, JSON.stringify({ acceptedAt: nowIso(), reason, accepted }, null, 2) + '\n');
  console.log(`wrote ${path.relative(root, file)}`);
  return 0;
}

main().then(
  (code) => (process.exitCode = code),
  (err) => {
    console.error(`error: ${err.message}`);
    process.exitCode = 3;
  },
);
