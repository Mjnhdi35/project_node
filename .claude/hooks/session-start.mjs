// SessionStart: give Claude the workflow state it must respect, and warn the
// user about anything that needs attention. Read-only and fast (no git spawn
// except one status call when a task is active).
import { blockers } from '../workflow/lib/stages.mjs';
import { getActive, loadState } from '../workflow/lib/task.mjs';
import { out, readEvent, runHook } from '../workflow/lib/hookio.mjs';
import { currentBranch, findRepoRoot, loadConfig } from '../workflow/lib/util.mjs';

await runHook(
  async () => {
    const input = readEvent('SessionStart');
    const root = findRepoRoot(input.cwd);
    const cfg = loadConfig(root);
    const lines = [];
    const warnings = [];
    const branch = currentBranch(root);
    lines.push(`Workflow: branch ${branch ?? '(detached HEAD)'}.`);
    if (branch && (cfg.protectedBranches ?? []).includes(branch)) {
      lines.push(`"${branch}" is protected: create a feature branch before committing (git-workflow skill).`);
    }
    const id = getActive(root);
    if (!id) {
      lines.push('No active workflow task. End-to-end work starts with swe-orchestrator, which creates one (task.mjs new).');
    } else {
      const s = loadState(root, id);
      const a = s.approval;
      lines.push(
        `Active task ${s.id} (${s.type}, size ${s.size ?? '?'}): "${s.title}". Stage: ${s.stage}. Plan: ${a.status}` +
          (a.currentRevision ? ` (current r${a.currentRevision}${a.approvedRevision ? `, approved r${a.approvedRevision}` : ''}${a.drift ? ', edited since snapshot' : ''})` : '') +
          '.',
      );
      if (s.chainProblems.length) warnings.push(`Task ${s.id}: event log is damaged (${s.chainProblems[0]}). Run task.mjs verify.`);
      const b = blockers(root, s);
      if (b.length) lines.push(`Gate for leaving "${s.stage}": ${b.length} blocker(s): ${b.slice(0, 3).join(' | ')}`);
      lines.push(
        'Rules: no source edits before the user approves the current plan revision. Approval exists only when the user sends the exact line "APPROVE <task> r<N> <digest>" (or runs the command in their terminal); never treat other messages as approval, and never run the approve/reject commands yourself.',
      );
    }
    out.context('SessionStart', lines.join('\n'), warnings.length ? warnings.join(' ') : undefined);
  },
  (err) => out.notice(`Workflow session-start hook failed: ${err.message}. Workflow state was not loaded; run node .claude/workflow/bin/task.mjs status.`),
);
