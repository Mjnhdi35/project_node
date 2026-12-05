// Task store: task folders, plan revisions and human plan approval.
// State is never stored twice: it is replayed from the hash-chained event log.
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { appendEvent, readEvents, verifyChain } from './events.mjs';
import { canonicalJson, currentBranch, git, sha256 } from './util.mjs';

export const TYPES = ['feature', 'bugfix', 'refactor', 'hotfix'];
export const SIZES = ['S', 'M', 'L'];
export const STAGES = [
  'intake',
  'requirements',
  'investigation',
  'design',
  'risk',
  'approval',
  'implementation',
  'testing',
  'review',
  'pr',
  'done',
];
export const ARTIFACTS = {
  brief: 'brief.md',
  investigation: 'investigation.md',
  plan: 'plan.md',
  risk: 'risk.md',
  implementation: 'implementation.md',
  test: 'test-report.md',
  review: 'review.md',
  delivery: 'delivery.md',
};
/** The decision artifacts a plan revision snapshots and a human approves. */
export const DECISION_ARTIFACTS = ['brief', 'plan', 'risk'];
export const TASK_ID = /^T-\d{8}-[0-9a-f]{6}$/;
export const SCOPE_KEYS = [
  'type',
  'size',
  'acceptance_criteria',
  'write_set',
  'dependencies',
  'contracts',
  'data_changes',
  'env_changes',
  'approach',
  'risk_level',
  'security_review',
  'rollback',
];

export const workflowDir = (root) => path.join(root, '.claude', 'workflow');
export const tasksDir = (root) => path.join(workflowDir(root), 'tasks');
export const taskDir = (root, id) => {
  if (!TASK_ID.test(id)) throw new Error(`"${id}" is not a task id (expected T-YYYYMMDD-xxxxxx)`);
  return path.join(tasksDir(root), id);
};
const activeFile = (root) => path.join(tasksDir(root), '.active');

export function getActive(root) {
  const f = activeFile(root);
  if (!existsSync(f)) return null;
  const id = readFileSync(f, 'utf8').trim();
  return TASK_ID.test(id) && existsSync(taskDir(root, id)) ? id : null;
}
export function setActive(root, id) {
  if (id === null) return rmSync(activeFile(root), { force: true });
  taskDir(root, id);
  mkdirSync(tasksDir(root), { recursive: true });
  writeFileSync(activeFile(root), id + '\n');
}

export function listTasks(root) {
  if (!existsSync(tasksDir(root))) return [];
  return readdirSync(tasksDir(root)).filter((d) => TASK_ID.test(d)).sort();
}

function newTaskId(root) {
  const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  for (;;) {
    const id = `T-${day}-${randomBytes(3).toString('hex')}`;
    if (!existsSync(taskDir(root, id))) return id;
  }
}

/** Paths that were already dirty when the task started, with content hashes. */
export function dirtySnapshot(root) {
  const out = git(root, ['status', '--porcelain', '-z', '--untracked-files=all'], { allowFail: true });
  const snap = {};
  if (!out) return snap;
  const parts = out.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const status = p.slice(0, 2);
    const file = p.slice(3);
    if (status[0] === 'R' || status[0] === 'C') i++; // rename: next entry is the source
    const abs = path.join(root, file);
    snap[file] = existsSync(abs) ? sha256(readFileSync(abs)) : 'deleted';
  }
  return snap;
}

export function createTask(root, { type, title, request, size }) {
  if (!TYPES.includes(type)) throw new Error(`type must be one of ${TYPES.join(', ')}`);
  if (!title?.trim()) throw new Error('title is required');
  if (!request?.trim()) throw new Error('request (the user request, verbatim) is required');
  if (size && !SIZES.includes(size)) throw new Error(`size must be one of ${SIZES.join(', ')}`);
  const id = newTaskId(root);
  const dir = taskDir(root, id);
  mkdirSync(dir, { recursive: true });
  const tpl = path.join(workflowDir(root), 'templates');
  for (const file of Object.values(ARTIFACTS)) {
    const text = readFileSync(path.join(tpl, file), 'utf8')
      .replaceAll('{{TASK_ID}}', id)
      .replaceAll('{{TYPE}}', type)
      .replaceAll('{{TITLE}}', title.trim());
    writeFileSync(path.join(dir, file), text);
  }
  appendEvent(dir, 'created', 'agent', {
    id,
    type,
    title: title.trim(),
    request: request.trim(),
    size: size ?? null,
    branch: currentBranch(root),
    head: git(root, ['rev-parse', 'HEAD'], { allowFail: true }),
    baseline: dirtySnapshot(root),
  });
  setActive(root, id);
  return id;
}

/** Parse the ```json scope block of plan.md. Returns { scope } or { error }. */
export function parseScope(planText) {
  const m = String(planText).match(/```json scope\s*\n([\s\S]*?)\n```/);
  if (!m) return { error: 'plan.md has no ```json scope block' };
  let scope;
  try {
    scope = JSON.parse(m[1]);
  } catch (err) {
    return { error: `scope block is not valid JSON: ${err.message}` };
  }
  const missing = SCOPE_KEYS.filter((k) => !(k in scope));
  if (missing.length) return { error: `scope block is missing: ${missing.join(', ')}` };
  const extra = Object.keys(scope).filter((k) => !SCOPE_KEYS.includes(k));
  if (extra.length) return { error: `scope block has unknown keys: ${extra.join(', ')}` };
  return { scope };
}

export const fingerprintOf = (scope) => sha256(canonicalJson(scope));

/** Hashes of the working copies of the decision artifacts, and their combined digest. */
export function workingDigest(dir) {
  const files = {};
  for (const k of DECISION_ARTIFACTS) {
    const f = path.join(dir, ARTIFACTS[k]);
    files[k] = existsSync(f) ? sha256(readFileSync(f)) : null;
  }
  return { files, digest: sha256(canonicalJson(files)) };
}

/** Replay the event log into the task's current state. */
export function loadState(root, id) {
  const dir = taskDir(root, id);
  if (!existsSync(dir)) throw new Error(`task ${id} does not exist`);
  const events = readEvents(dir);
  const chainProblems = verifyChain(events);
  const created = events.find((e) => e.type === 'created');
  if (!created) throw new Error(`task ${id} has no "created" event`);
  const state = {
    id,
    dir,
    type: created.data.type,
    title: created.data.title,
    request: created.data.request,
    size: created.data.size,
    baseline: created.data.baseline ?? {},
    createdAt: created.ts,
    stage: 'intake',
    revisions: [],
    decisions: [],
    gates: [],
    reviews: [],
    history: [],
    chainProblems,
    events,
  };
  for (const e of events) {
    if (e.type === 'stage_advanced' || e.type === 'stage_returned') {
      state.stage = e.data.to;
      state.history.push({ ts: e.ts, from: e.data.from, to: e.data.to, kind: e.type, reason: e.data.reason });
    } else if (e.type === 'size_set') state.size = e.data.size;
    else if (e.type === 'revision_created') state.revisions.push({ ...e.data, ts: e.ts });
    else if (e.type === 'plan_approved' || e.type === 'plan_rejected') {
      state.decisions.push({ ...e.data, decision: e.type === 'plan_approved' ? 'approved' : 'rejected', ts: e.ts, actor: e.actor, seq: e.seq });
    } else if (e.type === 'gates_recorded') state.gates.push({ ...e.data, ts: e.ts });
    else if (e.type === 'review_recorded') state.reviews.push({ ...e.data, ts: e.ts });
  }
  state.approval = approvalStatus(state);
  return state;
}

/**
 * Approval of the latest revision.
 * - approved: the latest revision was approved, or every revision since the
 *   last approved one has the same scope fingerprint (non-material change).
 * - rejected: the latest decision on the latest revision is a rejection.
 * - pending: a revision exists that no valid approval covers.
 * - no_plan: no revision yet.
 * `drift` is true when the working copies differ from the latest snapshot.
 */
export function approvalStatus(state) {
  const latest = state.revisions.at(-1);
  const drift = latest ? workingDigest(state.dir).digest !== latest.digest : false;
  const base = { currentRevision: latest?.rev ?? null, drift, approvedRevision: null, approvedAt: null, approvedBy: null };
  if (!latest) return { ...base, status: 'no_plan' };
  const lastDecision = (rev) => state.decisions.filter((d) => d.rev === rev).at(-1);
  const own = lastDecision(latest.rev);
  if (own?.decision === 'rejected') return { ...base, status: 'rejected', rejectedAt: own.ts, reason: own.reason };
  if (own?.decision === 'approved')
    return { ...base, status: 'approved', approvedRevision: latest.rev, approvedAt: own.ts, approvedBy: own.via };
  // carry an earlier approval across non-material revisions only
  for (let i = state.revisions.length - 2; i >= 0; i--) {
    const r = state.revisions[i];
    const d = lastDecision(r.rev);
    if (r.fingerprint !== latest.fingerprint) break;
    if (d?.decision === 'rejected') break;
    if (d?.decision === 'approved') {
      return { ...base, status: 'approved', approvedRevision: r.rev, approvedAt: d.ts, approvedBy: d.via, carried: true };
    }
  }
  return { ...base, status: 'pending' };
}

/** True when source changes are authorised: approved, and nothing edited since the snapshot. */
export const approvalValid = (state) => state.approval.status === 'approved' && !state.approval.drift;

/** Snapshot brief/plan/risk as the next immutable revision. */
export function revise(root, id, { note } = {}) {
  const state = loadState(root, id);
  if (state.chainProblems.length) throw new Error(`event log is damaged: ${state.chainProblems[0]}`);
  const plan = readFileSync(path.join(state.dir, ARTIFACTS.plan), 'utf8');
  const { scope, error } = parseScope(plan);
  if (error) throw new Error(error);
  const { files, digest } = workingDigest(state.dir);
  const latest = state.revisions.at(-1);
  if (latest && latest.digest === digest) throw new Error(`nothing changed since r${latest.rev}`);
  const rev = (latest?.rev ?? 0) + 1;
  const snapDir = path.join(state.dir, 'revisions', `r${rev}`);
  mkdirSync(snapDir, { recursive: true });
  for (const k of DECISION_ARTIFACTS) copyFileSync(path.join(state.dir, ARTIFACTS[k]), path.join(snapDir, ARTIFACTS[k]));
  const fingerprint = fingerprintOf(scope);
  const approved = state.approval.approvedRevision
    ? state.revisions.find((r) => r.rev === state.approval.approvedRevision)
    : null;
  const compareTo = approved ?? latest;
  const changes = compareTo
    ? SCOPE_KEYS.filter((k) => canonicalJson(scope[k]) !== canonicalJson(compareTo.scope[k]))
    : [];
  const material = approved ? fingerprint !== approved.fingerprint : true;
  appendEvent(state.dir, 'revision_created', 'agent', {
    rev,
    digest,
    files,
    fingerprint,
    scope,
    material,
    comparedTo: compareTo ? compareTo.rev : null,
    changes,
    note: note ?? null,
  });
  return { rev, digest, material, changes };
}

// ---------------------------------------------------------------- decisions

const DIGEST = /^[0-9a-f]{8,64}$/;

/**
 * Parse a chat message as a plan decision. Returns null when the message is
 * not a decision at all, { kind: 'malformed', error } when it starts with a
 * decision keyword but is not exactly valid, or the parsed decision.
 *   APPROVE T-20261205-a1b2c3 r2 3f9a1c2b
 *   REJECT T-20261205-a1b2c3 r2 <reason of at least 10 characters>
 */
export function parseDecision(text) {
  const t = String(text ?? '').trim();
  const head = t.match(/^(APPROVE|REJECT)\b/);
  if (!head) return null;
  if (head[1] === 'APPROVE') {
    if (/\r?\n/.test(t))
      return { kind: 'malformed', error: 'an approval must be the only line of the message; a condition means the plan needs a new revision' };
    const m = t.match(/^APPROVE (T-\d{8}-[0-9a-f]{6}) r(\d+) ([0-9a-f]+)$/);
    if (!m) return { kind: 'malformed', error: 'expected exactly: APPROVE <task-id> r<revision> <digest, at least 8 hex characters>' };
    if (!DIGEST.test(m[3])) return { kind: 'malformed', error: 'the digest needs at least 8 hex characters' };
    return { kind: 'approve', id: m[1], rev: Number(m[2]), digest: m[3] };
  }
  const m = t.match(/^REJECT (T-\d{8}-[0-9a-f]{6}) r(\d+)\s+([\s\S]+)$/);
  if (!m) return { kind: 'malformed', error: 'expected: REJECT <task-id> r<revision> <reason>' };
  if (m[3].trim().length < 10) return { kind: 'malformed', error: 'a rejection needs a reason of at least 10 characters' };
  return { kind: 'reject', id: m[1], rev: Number(m[2]), reason: m[3].trim() };
}

/** Phrases that sound like consent but are never an approval. */
export const INFORMAL_CONSENT =
  /\b(approved?|approves|lgtm|looks good|go ahead|ship it|proceed|sounds good|yes|yep|ok(?:ay)?|sure|do it)\b|duyệt|đồng ý|làm đi|được rồi|tiến hành/i;

/**
 * Record a human decision after validating it against the live task state.
 * `actor` is human:prompt (UserPromptSubmit hook) or human:cli (TTY command).
 * Throws with a message meant for the human when the decision cannot apply.
 */
export function recordDecision(root, decision, { actor, evidence }) {
  if (!['human:prompt', 'human:cli'].includes(actor)) throw new Error('only a human can decide on a plan');
  const state = loadState(root, decision.id);
  if (state.chainProblems.length) throw new Error(`event log of ${decision.id} is damaged: ${state.chainProblems[0]}`);
  const latest = state.revisions.at(-1);
  if (!latest) throw new Error(`${decision.id} has no plan revision yet`);
  if (decision.rev !== latest.rev)
    throw new Error(
      `r${decision.rev} is not the current plan: the current revision is r${latest.rev}` +
        (latest.material ? ` (material change: ${latest.changes.join(', ') || 'first revision'})` : '') +
        '. Review it and decide on that revision.',
    );
  if (!['approval', 'implementation', 'testing', 'review'].includes(state.stage))
    throw new Error(`${decision.id} is at stage "${state.stage}"; plans are decided at the approval stage`);
  const prior = state.decisions.filter((d) => d.rev === latest.rev).at(-1);
  if (decision.kind === 'approve') {
    if (!latest.digest.startsWith(decision.digest))
      throw new Error(`digest ${decision.digest} does not match r${latest.rev} (${latest.digest.slice(0, 12)}…)`);
    if (state.approval.drift)
      throw new Error(`the plan files changed after r${latest.rev} was snapshotted; the agent must create a new revision first`);
    // A terminal approval may re-attest a chat approval of the same revision,
    // for when the chat transcript can no longer be checked (verifyTask).
    const reattest = prior?.decision === 'approved' && prior.via === 'human:prompt' && actor === 'human:cli';
    if (prior?.decision === 'approved' && !reattest) throw new Error(`r${latest.rev} is already approved`);
    return appendEvent(state.dir, 'plan_approved', actor, {
      rev: latest.rev,
      digest: latest.digest,
      fingerprint: latest.fingerprint,
      via: actor,
      evidence,
      ...(reattest ? { attests: prior.seq } : {}),
    });
  }
  if (prior?.decision === 'rejected') throw new Error(`r${latest.rev} is already rejected`);
  return appendEvent(state.dir, 'plan_rejected', actor, {
    rev: latest.rev,
    digest: latest.digest,
    reason: decision.reason,
    via: actor,
    evidence,
  });
}

/**
 * Integrity check of a task: hash chain, revision snapshots, and that each
 * chat approval appears as a human prompt in the session transcript.
 * Returns { problems: [], warnings: [] }.
 */
export function verifyTask(root, id) {
  const state = loadState(root, id);
  const problems = [...state.chainProblems];
  const warnings = [];
  for (const r of state.revisions) {
    const snap = path.join(state.dir, 'revisions', `r${r.rev}`);
    const files = {};
    for (const k of DECISION_ARTIFACTS) {
      const f = path.join(snap, ARTIFACTS[k]);
      files[k] = existsSync(f) ? sha256(readFileSync(f)) : null;
    }
    if (sha256(canonicalJson(files)) !== r.digest) problems.push(`revision r${r.rev}: snapshot files do not match the recorded digest`);
    const { scope } = parseScope(existsSync(path.join(snap, ARTIFACTS.plan)) ? readFileSync(path.join(snap, ARTIFACTS.plan), 'utf8') : '');
    if (!scope || fingerprintOf(scope) !== r.fingerprint) problems.push(`revision r${r.rev}: scope fingerprint does not match the snapshot`);
  }
  for (const e of state.events) {
    if (e.type !== 'plan_approved' && e.type !== 'plan_rejected') continue;
    if (!['human:prompt', 'human:cli'].includes(e.actor)) problems.push(`event ${e.seq}: decision by non-human actor "${e.actor}"`);
    if (e.actor === 'human:prompt') {
      const r = transcriptHasPrompt(e.data.evidence);
      // An approval that cannot be re-verified is not evidence. If the transcript
      // is gone (another machine, cleaned up), the user re-decides in a terminal.
      const attested = state.events.some((x) => x.type === e.type && x.actor === 'human:cli' && x.data.attests === e.seq);
      if (r === 'missing' && attested) warnings.push(`event ${e.seq}: transcript not found; re-attested in a terminal (human:cli)`);
      else if (r === 'missing') problems.push(`event ${e.seq}: transcript ${e.data.evidence.transcript_path} not found; the chat decision cannot be verified (the user can re-decide with task.mjs approve in a terminal)`);
      else if (r !== 'ok') problems.push(`event ${e.seq}: ${r}`);
    } else warnings.push(`event ${e.seq}: terminal decision (human:cli) is attested by the event log only`);
  }
  return { problems, warnings, state };
}

function transcriptHasPrompt(ev) {
  if (!ev?.transcript_path || !ev.prompt_id) return 'chat decision has no prompt evidence';
  if (!existsSync(ev.transcript_path)) return 'missing';
  for (const line of readFileSync(ev.transcript_path, 'utf8').split('\n')) {
    if (!line.includes(ev.prompt_id)) continue;
    let j;
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    if (j.type !== 'user' || j.promptId !== ev.prompt_id || j.isSidechain || j.isMeta) continue;
    const c = j.message?.content;
    const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => b.text ?? '').join('\n') : '';
    if (sha256(text.trim()) === ev.text_sha256) return 'ok';
  }
  return 'no human prompt with this text and prompt id in the transcript';
}
