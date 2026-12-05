// PR title and body from the task's records. Every number in the body comes
// from a recorded source (event log, gate run, artifact), never from memory.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { sections } from './artifacts.mjs';
import { STATUSES } from './gates.mjs';
import { latestGateRun } from './stages.mjs';
import { ARTIFACTS, verifyTask } from './task.mjs';
import { git, toPosix } from './util.mjs';

const TYPE_PREFIX = { feature: 'feat', bugfix: 'fix', refactor: 'refactor', hotfix: 'fix' };

/** Conventional-commit title: type(scope): summary, lowercase, ≤ 72 chars. */
export function prTitle(state, scope) {
  const dirs = [...new Set((scope?.write_set ?? []).map((g) => g.split('/').slice(0, 2)).filter((p) => ['apps', 'libs'].includes(p[0])).map((p) => p[1]))];
  const sc = dirs.length === 1 ? `(${dirs[0]})` : '';
  const summary = state.title.trim().replace(/\.$/, '');
  const t = `${TYPE_PREFIX[state.type]}${sc}: ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`;
  return t.length <= 72 ? t : t.slice(0, 71) + '…';
}

const read = (dir, kind) => {
  const f = path.join(dir, ARTIFACTS[kind]);
  return existsSync(f) ? readFileSync(f, 'utf8') : '';
};

/** Remote owner/repo from the origin URL, or null. */
export function remoteSlug(root) {
  const url = git(root, ['remote', 'get-url', 'origin'], { allowFail: true }) ?? '';
  return url.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/)?.[1] ?? null;
}

export function buildPr(root, state, { blockers = [] } = {}) {
  const latest = state.revisions.at(-1);
  const scope = latest?.scope;
  const a = state.approval;
  const approvedRev = state.revisions.find((r) => r.rev === a.approvedRevision);
  const head = git(root, ['rev-parse', 'HEAD'], { allowFail: true });
  const slug = remoteSlug(root);
  const rel = toPosix(path.relative(root, state.dir));
  const link = (file) => (slug && head ? `[${file}](https://github.com/${slug}/blob/${head}/${rel}/${file})` : `\`${rel}/${file}\``);
  const g = latestGateRun(state);
  const review = sections(read(state.dir, 'review'));
  const risk = sections(read(state.dir, 'risk'));
  const delivery = sections(read(state.dir, 'delivery'));
  const coverage = sections(read(state.dir, 'test'))['Acceptance criteria coverage'] ?? '';
  const base = g?.run?.git.mergeBase ?? null;
  const commits = base && head ? git(root, ['log', '--format=%h %s', `${base}..${head}`], { allowFail: true }) : null;

  const lines = [];
  if (blockers.length) {
    lines.push('> [!WARNING]', '> **Not ready to open.** The workflow gates report:', ...blockers.map((b) => `> - ${b}`), '');
  }
  lines.push('## Summary', '', (delivery.Outcome ?? '').trim() || '_No outcome recorded in delivery.md._', '');
  lines.push(
    '## Task',
    '',
    `- Task: \`${state.id}\` (${state.type}, size ${state.size ?? '?'})`,
    approvedRev
      ? `- Approved plan: **r${approvedRev.rev}** (digest \`${approvedRev.digest.slice(0, 12)}\`), approved ${a.approvedAt} via ${a.approvedBy}${a.carried ? `; current r${a.currentRevision} has the same scope` : ''}`
      : `- Approved plan: **none** (status ${a.status})`,
    `- Plan history: ${state.revisions.map((r) => `r${r.rev}${r.material ? ' (material)' : ''}`).join(', ') || 'none'}; decisions: ${state.decisions.map((d) => `r${d.rev} ${d.decision}`).join(', ') || 'none'}`,
    '',
  );
  const integrity = verifyTask(root, state.id);
  lines.splice(lines.length - 1, 0, `- Record integrity (task.mjs verify): ${integrity.problems.length ? `**FAILED** — ${integrity.problems.join('; ')}` : 'ok'}${integrity.warnings.length ? ` (${integrity.warnings.length} warning(s))` : ''}`);
  lines.push('## Acceptance criteria', '', '| Criterion | Evidence |', '| --- | --- |');
  for (const [id, text] of Object.entries(scope?.acceptance_criteria ?? {})) {
    const ev = coverage.split('\n').find((l) => l.includes(id))?.replace(/^\s*[-|]\s*/, '').replace(`${id}`, '').replace(/^[:\s|]+/, '').trim();
    lines.push(`| ${id}: ${String(text).replaceAll('|', '/')} | ${(ev || '**no coverage recorded**').replaceAll('|', '/')} |`);
  }
  lines.push('');
  lines.push('## Quality gates', '');
  if (!g?.run) lines.push('**No gate run recorded.**', '');
  else {
    lines.push(
      `Run \`${g.run.id}\` on \`${g.run.git.head?.slice(0, 12)}\`${g.run.git.dirty ? ' (with uncommitted changes)' : ''}: **${g.run.verdict}** — ${STATUSES.map((s) => `${s} ${g.run.summary[s]}`).join(', ')}.`,
      '',
      '| Check | Status | Exit | Note |',
      '| --- | --- | --- | --- |',
      ...g.run.results.filter((r) => r.status !== 'NOT_APPLICABLE').map((r) => `| ${r.id} | ${r.status} | ${r.exitCode ?? '—'} | ${(r.reason ?? '').replaceAll('|', '/')} |`),
      '',
      `${g.run.results.filter((r) => r.status === 'NOT_APPLICABLE').length} check(s) not applicable; full record: ${link(`gates/${g.rec.run}.json`)}.`,
      '',
    );
  }
  lines.push('## Review', '');
  const verdictOf = (s) => (s ?? '').match(/Verdict: (\w[\w ]*)/)?.[1]?.trim() ?? 'not recorded';
  lines.push(`- Code review: **${verdictOf(review['Code review'])}**`, `- Security review: **${verdictOf(review['Security review'])}**`);
  const findings = (review.Findings ?? '').split('\n').filter((l) => /^\s*- /.test(l));
  const open = findings.filter((l) => /\|\s*(open|accepted)\s*$/i.test(l));
  lines.push(`- Findings: ${findings.length} total, ${findings.length - open.length} fixed, ${open.length} open or accepted`, ...open.map((l) => `  ${l.trim()}`), '');
  lines.push('## Remaining risks', '', (delivery['Unresolved risks'] ?? '').trim() || '_none recorded_', '');
  if ((risk.Rollback ?? '').trim()) lines.push('**Rollback:** ' + risk.Rollback.trim().replace(/\n+/g, ' '), '');
  lines.push('## Artifacts', '', ...Object.values(ARTIFACTS).map((f) => `- ${link(f)}`), `- ${link('events.jsonl')} (hash-chained task log)`, '');
  if (commits) lines.push('## Commits', '', '```', commits, '```', '');
  lines.push('---', 'Merge with **Squash and merge** after review. This PR was prepared by the workflow; it is never auto-merged.');
  return { title: prTitle(state, scope), body: lines.join('\n') + '\n' };
}
