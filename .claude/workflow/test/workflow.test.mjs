// Stage gates, artifact completeness, task types, hooks and PR generation.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { validateArtifact } from '../lib/artifacts.mjs';
import { detectRepo, planChecks, runChecks, summarize } from '../lib/gates.mjs';
import { advance, blockers } from '../lib/stages.mjs';
import { createTask, loadState } from '../lib/task.mjs';
import { callHook, fillDecisionArtifacts, git, makeRepo, runCli } from './helpers.mjs';

const tpl = (f) => readFileSync(path.join(import.meta.dirname, '..', 'templates', f), 'utf8');

test('blank templates are incomplete, with the reasons listed', () => {
  for (const [kind, file] of Object.entries({ brief: 'brief.md', investigation: 'investigation.md', plan: 'plan.md', risk: 'risk.md', implementation: 'implementation.md', test: 'test-report.md', review: 'review.md', delivery: 'delivery.md' })) {
    const p = validateArtifact(kind, tpl(file), { type: 'feature' });
    assert.ok(p.length > 0, `${file} should be incomplete`);
    assert.ok(p.some((x) => /_TBD_|missing or empty/.test(x)));
  }
});

test('type-specific sections are required', () => {
  const brief = '## Request\nr\n## Goal\ng\n## Acceptance criteria\n- AC-1: x\n## Scope\ns\n## Size\nS\n## Open questions\nnone\n';
  assert.deepEqual(validateArtifact('brief', brief, { type: 'feature' }), []);
  assert.ok(validateArtifact('brief', brief, { type: 'bugfix' }).some((p) => /Reproduction/.test(p)));
  assert.ok(validateArtifact('brief', brief, { type: 'hotfix' }).some((p) => /Impact/.test(p)));
  assert.ok(validateArtifact('brief', brief, { type: 'refactor' }).some((p) => /Behaviour preserved/.test(p)));
  assert.ok(validateArtifact('brief', brief.replace('none', '[blocking] which DB?'), { type: 'feature' }).some((p) => /blocking/.test(p)));
});

for (const type of ['feature', 'bugfix', 'refactor', 'hotfix']) {
  test(`${type}: transitions are blocked until mandatory content exists, then reach approval`, () => {
    const repo = makeRepo();
    try {
      const id = createTask(repo.root, { type, title: `a ${type}`, request: 'r' });
      const blocked = advance(repo.root, id); // intake → requirements is open (request recorded)
      assert.ok(blocked.ok);
      const r2 = advance(repo.root, id); // requirements: blank brief
      assert.equal(r2.ok, false);
      assert.ok(r2.blockers.length > 0);
      fillDecisionArtifacts(loadState(repo.root, id).dir, { type });
      for (let i = 0; i < 4; i++) assert.ok(advance(repo.root, id).ok);
      const s = loadState(repo.root, id);
      assert.equal(s.stage, 'approval');
      assert.equal(s.approval.status, 'pending');
      assert.equal(s.size, 'S');
    } finally {
      repo.cleanup();
    }
  });
}

test('design gate: write set, AC sync, test plan and security review are enforced', () => {
  const repo = makeRepo();
  try {
    const id = createTask(repo.root, { type: 'feature', title: 't', request: 'r' });
    const dir = loadState(repo.root, id).dir;
    fillDecisionArtifacts(dir, { writeSet: [] });
    let b = blockers(repo.root, loadState(repo.root, id), 'design');
    assert.ok(b.some((x) => /write_set is empty/.test(x)));
    fillDecisionArtifacts(dir, { writeSet: ['apps/server/src/main.ts'] });
    b = blockers(repo.root, loadState(repo.root, id), 'design');
    assert.ok(b.some((x) => /security_review must be true/.test(x)), b.join('\n'));
    fillDecisionArtifacts(dir, { ac: { 'AC-1': 'a', 'AC-2': 'b' } });
    writeFileSync(path.join(dir, 'plan.md'), readFileSync(path.join(dir, 'plan.md'), 'utf8').replace('- AC-2: unit test', ''));
    b = blockers(repo.root, loadState(repo.root, id), 'design');
    assert.ok(b.some((x) => /AC-2 has no test/.test(x)), b.join('\n'));
  } finally {
    repo.cleanup();
  }
});

test('hooks: guard blocks source edits before approval and outside the write set; post-tool and stop report stray changes', () => {
  const repo = makeRepo();
  try {
    const id = createTask(repo.root, { type: 'feature', title: 't', request: 'r' });
    const dir = loadState(repo.root, id).dir;
    const write = (file) => callHook(repo.root, 'guard.mjs', 'PreToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(repo.root, file), content: 'x' } });
    let r = write('src/app.ts');
    assert.equal(r.json.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /before the plan is approved/);
    assert.equal(write(path.relative(repo.root, path.join(dir, 'brief.md'))).json, null, 'task artifacts stay writable');
    // a change made through the shell before approval
    writeFileSync(path.join(repo.root, 'src', 'app.ts'), 'export const app = 2;\n');
    r = callHook(repo.root, 'post-tool.mjs', 'PostToolUse', { tool_name: 'Bash', tool_input: { command: 'echo', description: 'x' }, tool_response: { stdout: '' } });
    assert.equal(r.json.decision, 'block');
    assert.match(r.json.reason, /src\/app\.ts: changed at stage/);
    r = callHook(repo.root, 'stop-check.mjs', 'Stop', { stop_hook_active: false, last_assistant_message: 'Done.' });
    assert.equal(r.json.decision, 'block');
    r = callHook(repo.root, 'stop-check.mjs', 'Stop', { stop_hook_active: true, last_assistant_message: 'Done.' });
    assert.equal(r.json.decision, undefined, 'never blocks twice');
    assert.ok(r.json.systemMessage);
    git(repo.root, 'checkout', '--', 'src/app.ts');
    // approve r1 as the user would, then the write set applies
    fillDecisionArtifacts(dir, { writeSet: ['src/app.ts'] });
    for (let i = 0; i < 5; i++) advance(repo.root, id);
    const s = loadState(repo.root, id);
    const text = `APPROVE ${id} r1 ${s.revisions[0].digest.slice(0, 10)}`;
    writeFileSync(path.join(repo.root, 't.jsonl'), JSON.stringify({ type: 'user', promptId: 'p1', message: { content: text } }) + '\n');
    const ap = callHook(repo.root, 'approval-prompt.mjs', 'UserPromptSubmit', { prompt: text, prompt_id: 'p1' }, { transcript: path.join(repo.root, 't.jsonl') });
    assert.match(ap.json.systemMessage, /approved and recorded/);
    assert.ok(advance(repo.root, id).ok);
    assert.equal(write('src/app.ts').json, null, 'allowed inside the write set');
    assert.equal(write('src/other.ts').json.hookSpecificOutput.permissionDecision, 'deny');
  } finally {
    repo.cleanup();
  }
});

test('hooks: invalid event schema fails safe and says why', () => {
  const repo = makeRepo();
  try {
    const r = callHook(repo.root, 'guard.mjs', 'PreToolUse', { tool_name: 'Bash', tool_input: { cmd: 'ls' } });
    assert.equal(r.json.hookSpecificOutput.permissionDecision, 'ask');
    assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /tool_input\.command/);
    assert.match(r.stderr, /unexpected event schema/);
    const s = callHook(repo.root, 'session-start.mjs', 'SessionStart', 'not json');
    assert.match(s.json.systemMessage, /hook failed/);
    const p = callHook(repo.root, 'post-tool.mjs', 'PostToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(repo.root, 'bad.json'), content: '{' }, tool_response: {} });
    void p;
  } finally {
    repo.cleanup();
  }
});

test('hooks: post-tool flags invalid JSON and JS syntax, cheaply', () => {
  const repo = makeRepo();
  try {
    writeFileSync(path.join(repo.root, 'bad.json'), '{ "a": ');
    let r = callHook(repo.root, 'post-tool.mjs', 'PostToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(repo.root, 'bad.json'), content: '' }, tool_response: {} });
    assert.match(r.json.reason, /not valid JSON/);
    writeFileSync(path.join(repo.root, 'bad.mjs'), 'export const = ;');
    r = callHook(repo.root, 'post-tool.mjs', 'PostToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(repo.root, 'bad.mjs'), content: '' }, tool_response: {} });
    assert.match(r.json.reason, /syntax error/);
  } finally {
    repo.cleanup();
  }
});

test('session start reports the active task and the approval rule', () => {
  const repo = makeRepo();
  try {
    const id = createTask(repo.root, { type: 'hotfix', title: 'fix crash', request: 'r' });
    const r = callHook(repo.root, 'session-start.mjs', 'SessionStart', {});
    const ctx = r.json.hookSpecificOutput.additionalContext;
    assert.match(ctx, new RegExp(id));
    assert.match(ctx, /APPROVE <task> r<N> <digest>/);
  } finally {
    repo.cleanup();
  }
});

test('gates: detection in a mixed repo, relevance, prerequisites and statuses', async () => {
  const repo = makeRepo({
    files: {
      'package.json': JSON.stringify({ name: 'mixed', private: true, workspaces: ['packages/*'], packageManager: 'yarn@4.1.0', devDependencies: {} }),
      'packages/lib/package.json': JSON.stringify({ name: '@m/lib', scripts: { build: 'x', test: 'x' } }),
      'packages/lib/index.js': 'export {};\n',
      'packages/app/package.json': JSON.stringify({ name: '@m/app', dependencies: { '@m/lib': 'workspace:^' }, scripts: { lint: 'x', test: 'x', 'test:e2e': 'x' } }),
      'packages/app/index.js': 'export {};\n',
      'packages/other/package.json': JSON.stringify({ name: '@m/other', scripts: { test: 'x' } }),
      'packages/zz/package.json': JSON.stringify({ name: '@m/zz', dependencies: { '@m/app': 'workspace:^' }, scripts: { test: 'x' } }),
      'tools/legacy/package.json': JSON.stringify({ name: 'legacy', scripts: { test: 'x' } }),
      'tools/legacy/package-lock.json': '{}',
    },
  });
  try {
    const d = detectRepo(repo.root);
    assert.equal(d.pm.name, 'yarn');
    assert.deepEqual(d.projects.map((p) => p.name).sort(), ['@m/app', '@m/lib', '@m/other', '@m/zz', 'legacy']);
    assert.equal(d.projects.find((p) => p.name === 'legacy').pm.name, 'npm', 'standalone project keeps its own package manager');
    assert.equal(d.projects.find((p) => p.name === '@m/app').checks.integration, 'test:e2e');
    const plan = planChecks(repo.root, d, ['packages/lib/index.js']);
    const st = (id) => plan.checks.find((c) => c.id === id);
    assert.ok(plan.affected.includes('@m/app'), 'dependents of a changed lib are affected');
    assert.equal(st('@m/other:unit').status, 'NOT_APPLICABLE');
    assert.equal(st('@m/app:typecheck').status, 'NOT_APPLICABLE');
    assert.equal(plan.checks[0].id, '@m/lib:build', 'consumed lib builds first');
    // execute with real commands: the lib build fails, so app checks are NOT_RUN
    const node = (code) => [process.execPath, '-e', `process.exit(${code})`];
    for (const c of plan.checks) if (c.argv && !c.status && !c.internal) c.argv = c.id === '@m/lib:build' ? node(1) : node(0);
    const fmt = plan.checks.find((c) => c.id === 'format');
    if (fmt) fmt.status = fmt.status ?? 'NOT_RUN';
    await runChecks(repo.root, plan.checks, { timeoutMs: 30_000 });
    assert.equal(st('@m/lib:build').status, 'FAIL');
    assert.equal(st('@m/lib:build').exitCode, 1);
    assert.ok(st('@m/lib:build').startedAt && st('@m/lib:build').finishedAt && st('@m/lib:build').command);
    assert.equal(st('@m/app:unit').status, 'NOT_RUN');
    assert.match(st('@m/app:unit').reason, /prerequisite @m\/lib:build did not pass/);
    assert.equal(summarize(plan.checks).verdict, 'FAIL');
    // a dependency without a build script is not a prerequisite (it has nothing to build)
    const p2 = planChecks(repo.root, d, ['packages/app/index.js']);
    assert.ok(p2.affected.includes('@m/zz'));
    assert.deepEqual(p2.checks.find((c) => c.id === '@m/zz:unit').needs ?? [], []);
  } finally {
    repo.cleanup();
  }
});

test('gates: a missing tool is NOT_RUN, never PASS', async () => {
  const checks = [{ id: 'x', kind: 'unit', argv: ['definitely-not-a-real-binary-xyz'], cwd: '' }];
  await runChecks(process.cwd(), checks, { timeoutMs: 30_000 });
  assert.equal(checks[0].status, 'NOT_RUN');
  assert.equal(summarize(checks).verdict, 'INCOMPLETE');
});

test('pr: refuses before the pr stage, preview lists blockers and links the task', () => {
  const repo = makeRepo();
  try {
    const id = createTask(repo.root, { type: 'feature', title: 'Add x endpoint', request: 'r' });
    mkdirSync(path.join(repo.root, 'x'), { recursive: true });
    const refused = runCli(repo.root, 'pr.mjs', [id]);
    assert.notEqual(refused.code, 0);
    assert.match(refused.out, /not ready/);
    const pv = runCli(repo.root, 'pr.mjs', [id, '--preview']);
    assert.equal(pv.code, 0, pv.out);
    const body = readFileSync(path.join(loadState(repo.root, id).dir, 'pr.md'), 'utf8');
    assert.match(body, /title: feat: add x endpoint/);
    assert.match(body, /Not ready to open/);
    assert.match(body, new RegExp(`Task: \`${id}\``));
    assert.match(body, /Approved plan: \*\*none\*\*/);
    assert.match(body, /never auto-merged/);
  } finally {
    repo.cleanup();
  }
});
