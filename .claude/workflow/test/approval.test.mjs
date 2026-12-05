// Plan approval: revisions, materiality, human-only decisions, history, integrity.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { advance } from '../lib/stages.mjs';
import { createTask, loadState, parseDecision, recordDecision, revise, verifyTask } from '../lib/task.mjs';
import { callHook, fillDecisionArtifacts, makeRepo, runCli } from './helpers.mjs';

let repo;
let id;
let dir;
before(() => {
  repo = makeRepo();
  id = createTask(repo.root, { type: 'feature', title: 'Add x endpoint', request: 'please add GET /x' });
  dir = loadState(repo.root, id).dir;
});
after(() => repo.cleanup());

const toApproval = () => {
  fillDecisionArtifacts(dir);
  for (let i = 0; i < 5; i++) {
    const r = advance(repo.root, id);
    assert.ok(r.ok, `advance from ${r.from}: ${r.blockers?.join('; ')}`);
  }
  return loadState(repo.root, id);
};

/** A transcript line as Claude Code writes it for a typed prompt. */
const transcriptWith = (promptId, text) => {
  const f = path.join(repo.root, `transcript-${promptId}.jsonl`);
  writeFileSync(f, JSON.stringify({ type: 'user', promptId, isSidechain: false, message: { role: 'user', content: text } }) + '\n');
  return f;
};
const prompt = (text, promptId = 'p-' + Math.random().toString(16).slice(2)) =>
  callHook(repo.root, 'approval-prompt.mjs', 'UserPromptSubmit', { prompt: text, prompt_id: promptId }, { transcript: transcriptWith(promptId, text) });

test('task ids are unique and well-formed', () => {
  const ids = new Set(Array.from({ length: 20 }, () => createTask(repo.root, { type: 'bugfix', title: 't', request: 'r' })));
  assert.equal(ids.size, 20);
  for (const x of ids) assert.match(x, /^T-\d{8}-[0-9a-f]{6}$/);
  runCli(repo.root, 'task.mjs', ['activate', id]);
});

test('decision parser accepts only the exact forms', () => {
  assert.equal(parseDecision('looks good, approve it'), null);
  assert.equal(parseDecision('yes'), null);
  assert.equal(parseDecision('APPROVE T-20261205-abcdef r2 0123abcd').kind, 'approve');
  assert.equal(parseDecision('APPROVE T-20261205-abcdef r2').kind, 'malformed');
  assert.equal(parseDecision('APPROVE T-20261205-abcdef r2 0123abcd\nbut also add caching').kind, 'malformed');
  assert.equal(parseDecision('REJECT T-20261205-abcdef r2 short').kind, 'malformed');
  assert.equal(parseDecision('REJECT T-20261205-abcdef r2 the write set is too wide').kind, 'reject');
});

test('entering approval snapshots revision r1 with status pending', () => {
  const s = toApproval();
  assert.equal(s.stage, 'approval');
  assert.equal(s.revisions.length, 1);
  assert.equal(s.approval.status, 'pending');
  assert.equal(s.approval.approvedRevision, null);
  assert.ok(advance(repo.root, id).blockers.some((b) => /waiting for the user's approval/.test(b)), 'implementation is blocked');
});

test('the agent cannot approve: library refuses non-human actors, CLI refuses under Claude Code', () => {
  const s = loadState(repo.root, id);
  const d = { kind: 'approve', id, rev: 1, digest: s.revisions[0].digest.slice(0, 12) };
  assert.throws(() => recordDecision(repo.root, d, { actor: 'agent' }), /only a human/);
  const cli = runCli(repo.root, 'task.mjs', ['approve', id, '--rev', '1', '--digest', d.digest], { env: { CLAUDECODE: '1' } });
  assert.notEqual(cli.code, 0);
  assert.match(cli.out, /human-only/);
  const noTty = runCli(repo.root, 'task.mjs', ['approve', id, '--rev', '1', '--digest', d.digest], { env: { CLAUDECODE: '', CLAUDE_CODE_ENTRYPOINT: '', AI_AGENT: '' }, input: id + '\n' });
  assert.notEqual(noTty.code, 0);
  assert.match(noTty.out, /interactive terminal/);
  assert.equal(loadState(repo.root, id).approval.status, 'pending');
});

test('a casual message is not an approval; Claude is told so', () => {
  const r = prompt('ok looks good, go ahead');
  assert.equal(r.code, 0);
  assert.match(r.json.hookSpecificOutput.additionalContext, /not a plan approval/);
  assert.equal(loadState(repo.root, id).approval.status, 'pending');
});

test('a malformed or wrong-digest approval is blocked and not recorded', () => {
  assert.equal(prompt(`APPROVE ${id} r1`).json.decision, 'block');
  const bad = prompt(`APPROVE ${id} r1 deadbeefdeadbeef`);
  assert.equal(bad.json.decision, 'block');
  assert.match(bad.json.reason, /does not match/);
  assert.equal(loadState(repo.root, id).decisions.length, 0);
});

test('the user rejects r1; the rejection is kept in history', () => {
  const r = prompt(`REJECT ${id} r1 the write set must include the tests folder`);
  assert.equal(r.json.decision, undefined, JSON.stringify(r.json));
  const s = loadState(repo.root, id);
  assert.equal(s.approval.status, 'rejected');
  assert.equal(s.decisions[0].decision, 'rejected');
  assert.equal(s.decisions[0].via, 'human:prompt');
});

test('a material revision r2 needs its own approval; the r1 token is stale', () => {
  fillDecisionArtifacts(dir, { writeSet: ['src/**', 'test/**'] });
  const r = revise(repo.root, id, { note: 'add tests folder' });
  assert.equal(r.rev, 2);
  assert.equal(r.material, true);
  assert.deepEqual(r.changes, ['write_set']);
  const s = loadState(repo.root, id);
  const stale = prompt(`APPROVE ${id} r1 ${s.revisions[0].digest.slice(0, 12)}`);
  assert.equal(stale.json.decision, 'block');
  assert.match(stale.json.reason, /not the current plan/);
  const ok = prompt(`APPROVE ${id} r2 ${s.revisions[1].digest.slice(0, 12)}`);
  assert.equal(ok.json.decision, undefined, JSON.stringify(ok.json));
  assert.match(ok.json.hookSpecificOutput.additionalContext, /approved plan r2/);
  const after2 = loadState(repo.root, id);
  assert.equal(after2.approval.status, 'approved');
  assert.equal(after2.approval.approvedRevision, 2);
  assert.ok(after2.approval.approvedAt);
});

test('editing the plan after approval suspends it until a new revision exists', () => {
  appendFileSync(path.join(dir, 'plan.md'), '\nA clarifying sentence.\n');
  const s = loadState(repo.root, id);
  assert.equal(s.approval.status, 'approved');
  assert.equal(s.approval.drift, true);
  assert.ok(advance(repo.root, id).blockers.some((b) => /changed after the last revision/.test(b)));
});

test('a non-material revision keeps the approval (same scope fingerprint)', () => {
  const r = revise(repo.root, id, { note: 'wording only' });
  assert.equal(r.material, false);
  const s = loadState(repo.root, id);
  assert.equal(s.approval.status, 'approved');
  assert.equal(s.approval.approvedRevision, 2);
  assert.equal(s.approval.currentRevision, 3);
  assert.equal(s.approval.carried, true);
});

test('a material change after approval revokes it; the old approval does not carry', () => {
  fillDecisionArtifacts(dir, { writeSet: ['src/**', 'test/**'], ac: { 'AC-1': 'GET /x returns 200', 'AC-2': 'GET /x is cached' } });
  const r = revise(repo.root, id, { note: 'new criterion' });
  assert.equal(r.material, true);
  assert.deepEqual(r.changes, ['acceptance_criteria']);
  const s = loadState(repo.root, id);
  assert.equal(s.approval.status, 'pending');
  assert.equal(s.approval.approvedRevision, null);
});

test('integrity: verify passes, then detects a tampered event and a forged approval', () => {
  const ok = verifyTask(repo.root, id);
  assert.deepEqual(ok.problems, []);
  const log = path.join(dir, 'events.jsonl');
  const original = readFileSync(log, 'utf8');
  // forged approval appended by "someone" with a valid-looking shape but no chain
  writeFileSync(log, original.replace('"plan_rejected"', '"plan_approved"'));
  assert.ok(verifyTask(repo.root, id).problems.length > 0, 'tampering is detected');
  writeFileSync(log, original);
  // a chat approval whose prompt is not in the transcript
  const s = loadState(repo.root, id);
  const lines = original.trim().split('\n').map(JSON.parse);
  const approved = lines.find((e) => e.type === 'plan_approved');
  writeFileSync(approved.data.evidence.transcript_path, '');
  const v = verifyTask(repo.root, id);
  assert.ok(v.problems.some((p) => /no human prompt/.test(p)), v.problems.join('\n'));
  void s;
});

test('integrity: a chat approval whose transcript is gone is a problem until re-attested in a terminal', () => {
  const r2 = makeRepo();
  try {
    const tid = createTask(r2.root, { type: 'bugfix', title: 'Fix y', request: 'y is wrong' });
    const tdir = loadState(r2.root, tid).dir;
    fillDecisionArtifacts(tdir, { type: 'bugfix' });
    for (let i = 0; i < 5; i++) assert.ok(advance(r2.root, tid).ok);
    const digest = loadState(r2.root, tid).revisions[0].digest;
    const text = `APPROVE ${tid} r1 ${digest.slice(0, 10)}`;
    const t = path.join(r2.root, 'gone.jsonl');
    writeFileSync(t, JSON.stringify({ type: 'user', promptId: 'pg', message: { content: text } }) + '\n');
    callHook(r2.root, 'approval-prompt.mjs', 'UserPromptSubmit', { prompt: text, prompt_id: 'pg' }, { transcript: t });
    assert.deepEqual(verifyTask(r2.root, tid).problems, []);
    writeFileSync(t, ''); // keep the file but drop the line: still a problem
    assert.ok(verifyTask(r2.root, tid).problems.some((p) => /no human prompt/.test(p)));


    rmSync(t);
    const missing = verifyTask(r2.root, tid);
    assert.ok(missing.problems.some((p) => /cannot be verified/.test(p)), 'a missing transcript is not evidence');
    // a second chat approval cannot paper over it
    assert.throws(() => recordDecision(r2.root, { kind: 'approve', id: tid, rev: 1, digest: digest.slice(0, 10) }, { actor: 'human:prompt', evidence: {} }), /already approved/);
    // the user re-attests in a terminal
    recordDecision(r2.root, { kind: 'approve', id: tid, rev: 1, digest: digest.slice(0, 10) }, { actor: 'human:cli', evidence: { tty: true } });
    const v = verifyTask(r2.root, tid);
    assert.deepEqual(v.problems, []);
    assert.ok(v.warnings.some((w) => /re-attested/.test(w)));
    assert.equal(loadState(r2.root, tid).approval.status, 'approved');
  } finally {
    r2.cleanup();
  }
});
