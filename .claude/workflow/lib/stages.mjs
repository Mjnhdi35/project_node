// Stage gates: what must hold before a task leaves each stage.
// `blockers()` returns human-readable reasons; an empty list means the gate is open.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { acceptanceIds, sections, validateArtifact } from './artifacts.mjs';
import { taskChanges, fingerprint } from './changes.mjs';
import { appendEvent } from './events.mjs';
import { renderGatesBlock } from './gates.mjs';
import {
  ARTIFACTS,
  STAGES,
  approvalValid,
  loadState,
  parseScope,
  revise,
  verifyTask,
  workingDigest,
} from './task.mjs';
import { currentBranch, git, loadConfig, matchesAny, readJsonFile } from './util.mjs';

/** Approximate overlap test of two globs: does a sample path of one match the other? */
const sample = (g) =>
  g
    .replace(/\*\*\//g, '')
    .replace(/\*\*/g, 'x')
    .replace(/\*/g, 'x')
    .replace(/\{([^,}]*)[^}]*\}/g, '$1');
export const globsOverlap = (a, b) => matchesAny(sample(a), [b]) || matchesAny(sample(b), [a]);

const read = (state, kind) => {
  const f = path.join(state.dir, ARTIFACTS[kind]);
  return existsSync(f) ? readFileSync(f, 'utf8') : null;
};
const artifactProblems = (state, kind) =>
  validateArtifact(kind, read(state, kind), { type: state.type }).map((p) => `${ARTIFACTS[kind]}: ${p}`);

function scopeProblems(root, state) {
  const plan = read(state, 'plan');
  const { scope, error } = parseScope(plan ?? '');
  if (error) return { problems: [`plan.md: ${error}`] };
  const problems = [];
  const cfg = loadConfig(root);
  if (scope.type !== state.type) problems.push(`plan.md scope: type is "${scope.type}" but the task is a ${state.type}`);
  if (state.size && scope.size !== state.size) problems.push(`plan.md scope: size "${scope.size}" differs from the brief's "${state.size}"`);
  if (!Array.isArray(scope.write_set) || !scope.write_set.length) problems.push('plan.md scope: write_set is empty');
  const briefIds = acceptanceIds(read(state, 'brief') ?? '');
  const scopeIds = Object.keys(scope.acceptance_criteria ?? {});
  if (briefIds.join() !== scopeIds.join())
    problems.push(`plan.md scope: acceptance_criteria ids [${scopeIds}] differ from brief.md [${briefIds}]`);
  const testPlan = sections(plan)['Test plan'] ?? '';
  for (const id of scopeIds) if (!testPlan.includes(id)) problems.push(`plan.md Test plan: ${id} has no test`);
  if (!['low', 'medium', 'high'].includes(scope.risk_level)) problems.push('plan.md scope: risk_level must be low, medium or high');
  if (!String(scope.rollback ?? '').trim()) problems.push('plan.md scope: rollback is empty');
  const sensitive = (scope.write_set ?? []).filter((g) => matchesAny(g.replace(/\*\*?$/, 'x'), cfg.securityPaths) || cfg.securityPaths?.some((p) => matchesAny(p.replace(/\*\*?/g, 'x'), [g])));
  if (sensitive.length && scope.security_review !== true)
    problems.push(`plan.md scope: write_set touches security-relevant paths (${sensitive.join(', ')}), so security_review must be true`);
  if (state.type === 'refactor' && (scope.contracts ?? []).some((c) => !/unchanged/i.test(c)))
    problems.push('plan.md scope: a refactor must keep contracts unchanged');
  return { scope, problems };
}

function riskProblems(root, state, scope) {
  const problems = artifactProblems(state, 'risk');
  const level = (sections(read(state, 'risk') ?? '')['Risk level'] ?? '').match(/\b(low|medium|high)\b/i)?.[1]?.toLowerCase();
  if (scope && level && level !== scope.risk_level) problems.push(`risk.md: risk level "${level}" differs from plan scope "${scope.risk_level}"`);
  const sec = sections(read(state, 'risk') ?? '')['Security review'] ?? '';
  if (scope?.security_review && !/\brequired\b/i.test(sec.replace(/not required/gi, '')))
    problems.push('risk.md: the plan needs a security review, so Security review must say "required"');
  return problems;
}

/** Latest gate run for the task, with its file. */
export function latestGateRun(state) {
  const rec = state.gates.at(-1);
  if (!rec) return null;
  const f = path.join(state.dir, 'gates', `${rec.run}.json`);
  return existsSync(f) ? { rec, run: readJsonFile(f), file: f } : { rec, run: null, file: f };
}

function changeProblems(root, state, scope, base) {
  const problems = [];
  const changed = taskChanges(root, state, base);
  const stray = changed.filter((f) => !matchesAny(f, scope?.write_set ?? []));
  if (stray.length) problems.push(`files changed outside the approved write set: ${stray.join(', ')} (revise the plan or revert them)`);
  return { problems, changed };
}

export function blockers(root, state, stage = state.stage) {
  const cfg = loadConfig(root);
  const base = cfg.base ?? 'origin/develop';
  const p = [];
  if (state.chainProblems.length) return [`event log is damaged: ${state.chainProblems.join('; ')}`];
  switch (stage) {
    case 'intake':
      if (!state.request?.trim()) p.push('the verbatim request is missing');
      break;
    case 'requirements': {
      p.push(...artifactProblems(state, 'brief'));
      break;
    }
    case 'investigation':
      p.push(...artifactProblems(state, 'investigation'));
      break;
    case 'design': {
      p.push(...artifactProblems(state, 'plan'));
      p.push(...scopeProblems(root, state).problems);
      break;
    }
    case 'risk': {
      const { scope, problems } = scopeProblems(root, state);
      p.push(...problems, ...riskProblems(root, state, scope));
      break;
    }
    case 'approval': {
      const a = state.approval;
      if (a.status === 'no_plan') p.push('no plan revision exists');
      else if (a.status === 'rejected') p.push(`r${a.currentRevision} was rejected: ${a.reason}. Revise the plan (task.mjs revise) and ask again.`);
      else if (a.status === 'pending') p.push(`r${a.currentRevision} is waiting for the user's approval`);
      if (a.drift) p.push('the brief, plan or risk changed after the last revision: run task.mjs revise');
      const branch = currentBranch(root);
      if (!branch || (cfg.protectedBranches ?? []).includes(branch))
        p.push(`implementation needs a feature branch; the current branch is ${branch ?? 'detached HEAD'}`);
      break;
    }
    case 'implementation': {
      if (!approvalValid(state)) p.push('the plan is not approved in its current form');
      const scope = state.revisions.at(-1)?.scope;
      const { problems, changed } = changeProblems(root, state, scope, base);
      p.push(...problems);
      if (!changed.length) p.push('no source change found');
      p.push(...artifactProblems(state, 'implementation'));
      const shas = (sections(read(state, 'implementation') ?? '').Commits ?? '').match(/\b[0-9a-f]{7,40}\b/g) ?? [];
      for (const sha of shas)
        if (git(root, ['cat-file', '-t', sha], { allowFail: true }) !== 'commit') p.push(`implementation.md: commit ${sha} does not exist`);
      break;
    }
    case 'testing': {
      if (!approvalValid(state)) p.push('the plan is not approved in its current form');
      const scope = state.revisions.at(-1)?.scope;
      const { problems, changed } = changeProblems(root, state, scope, base);
      p.push(...problems);
      const g = latestGateRun(state);
      if (!g) p.push('no quality gate run recorded: run gates.mjs --task ' + state.id);
      else if (!g.run) p.push(`gate run file ${g.file} is missing`);
      else {
        if (g.run.changes.fingerprint !== fingerprint(root, changed)) p.push(`files changed after gate run ${g.rec.run}; run the gates again`);
        if (g.run.verdict !== 'PASS') p.push(`gate run ${g.rec.run} verdict is ${g.run.verdict} (${Object.entries(g.run.summary).map(([k, v]) => `${k} ${v}`).join(', ')})`);
        const report = read(state, 'test') ?? '';
        if (!report.includes(renderGatesBlock(g.run, g.rec.sha256)))
          p.push('test-report.md: the Quality gates block does not match the latest gate run (regenerate it, never edit it)');
      }
      p.push(...artifactProblems(state, 'test'));
      const cov = sections(read(state, 'test') ?? '')['Acceptance criteria coverage'] ?? '';
      for (const id of Object.keys(scope?.acceptance_criteria ?? {})) if (!cov.includes(id)) p.push(`test-report.md: ${id} has no coverage entry`);
      break;
    }
    case 'review': {
      const scope = state.revisions.at(-1)?.scope;
      p.push(...artifactProblems(state, 'review'));
      const s = sections(read(state, 'review') ?? '');
      const { changed } = changeProblems(root, state, scope, base);
      const fp = (s['Reviewed change'] ?? '').match(/fingerprint: ([0-9a-f]{64})/)?.[1];
      if (fp && fp !== fingerprint(root, changed)) p.push('review.md: the change was edited after it was reviewed; review again');
      if (/Verdict: blocked/.test(s['Code review'] ?? '')) p.push('review.md: code review verdict is blocked');
      if (/Verdict: blocked/.test(s['Security review'] ?? '')) p.push('review.md: security review verdict is blocked');
      if (scope?.security_review && !/Verdict: ready/.test(s['Security review'] ?? '')) p.push('review.md: the plan requires a security review with "Verdict: ready"');
      const open = (s.Findings ?? '').split('\n').filter((l) => /^\s*-\s*(blocking|critical|high)\b/i.test(l) && /\|\s*open\s*$/i.test(l));
      if (open.length) p.push(`review.md: ${open.length} open blocking/critical/high finding(s)`);
      if (!approvalValid(state)) p.push('the plan is not approved in its current form');
      break;
    }
    case 'pr': {
      p.push(...artifactProblems(state, 'delivery'));
      p.push(...verifyTask(root, state.id).problems.map((x) => `integrity: ${x}`));
      if (!existsSync(path.join(state.dir, 'pr.md'))) p.push('pr.md not generated: run pr.mjs ' + state.id);
      break;
    }
    case 'done':
      p.push('the task is done');
      break;
    default:
      p.push(`unknown stage ${stage}`);
  }
  return p;
}

/** Move to the next stage when the current stage's gate is open. */
export function advance(root, id) {
  let state = loadState(root, id);
  const from = state.stage;
  const to = STAGES[STAGES.indexOf(from) + 1];
  if (!to) throw new Error(`${id} is already done`);
  const b = blockers(root, state, from);
  if (b.length) return { ok: false, from, to, blockers: b };
  if (from === 'requirements') {
    const size = (sections(read(state, 'brief')).Size ?? '').match(/\b([SML])\b/)[1];
    if (size !== state.size) appendEvent(state.dir, 'size_set', 'agent', { size });
  }
  let revision = null;
  if (to === 'approval') {
    const latest = state.revisions.at(-1);
    if (!latest || workingDigest(state.dir).digest !== latest.digest) revision = revise(root, id, { note: 'entering approval' });
  }
  appendEvent(state.dir, 'stage_advanced', 'agent', { from, to });
  state = loadState(root, id);
  return { ok: true, from, to, revision, state };
}

/** Return to an earlier stage, e.g. testing → implementation after a failure. */
export function returnTo(root, id, to, reason) {
  const state = loadState(root, id);
  if (!STAGES.includes(to) || STAGES.indexOf(to) >= STAGES.indexOf(state.stage))
    throw new Error(`can only return to an earlier stage than "${state.stage}"`);
  if (!reason?.trim()) throw new Error('a reason is required');
  appendEvent(state.dir, 'stage_returned', 'agent', { from: state.stage, to, reason: reason.trim() });
  return loadState(root, id);
}
