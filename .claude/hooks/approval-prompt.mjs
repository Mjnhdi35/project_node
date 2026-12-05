// UserPromptSubmit: the only place a chat message becomes a plan decision.
// It fires only for prompts the user submits, never for Claude's own output,
// so Claude cannot approve its own plan through it. A decision must be the
// exact line "APPROVE <task> r<N> <digest>" or "REJECT <task> r<N> <reason>",
// and must name the current revision: an old approval or a casual "ok" never
// authorises a changed plan.
import { getActive, INFORMAL_CONSENT, loadState, parseDecision, recordDecision } from '../workflow/lib/task.mjs';
import { out, readEvent, runHook } from '../workflow/lib/hookio.mjs';
import { findRepoRoot, sha256 } from '../workflow/lib/util.mjs';

let looksLikeDecision = false;
await runHook(
  async () => {
    const input = readEvent('UserPromptSubmit');
    const root = findRepoRoot(input.cwd);
    const d = parseDecision(input.prompt);
    looksLikeDecision = d !== null;
    if (d === null) {
      const id = getActive(root);
      if (!id || !INFORMAL_CONSENT.test(input.prompt)) return;
      const s = loadState(root, id);
      if (s.approval.status === 'approved' && !s.approval.drift) return;
      const r = s.revisions.at(-1);
      out.context(
        'UserPromptSubmit',
        `Workflow: this message is not a plan approval. Task ${id} plan ${r ? `r${r.rev} is ${s.approval.status}` : 'has no revision yet'}. ` +
          'Do not treat it as authorisation to implement. ' +
          (r ? `If the user wants to approve, they type exactly: APPROVE ${id} r${r.rev} ${r.digest.slice(0, 12)}` : ''),
      );
      return;
    }
    if (d.kind === 'malformed') {
      out.blockPrompt(`Not recorded: ${d.error}. Nothing was approved or rejected.`);
      return;
    }
    try {
      const e = recordDecision(root, d, {
        actor: 'human:prompt',
        evidence: {
          session_id: input.session_id,
          prompt_id: input.prompt_id ?? null,
          transcript_path: input.transcript_path,
          permission_mode: input.permission_mode ?? null,
          text_sha256: sha256(input.prompt.trim()),
        },
      });
      const verb = d.kind === 'approve' ? 'approved' : 'rejected';
      out.context(
        'UserPromptSubmit',
        `Workflow: the user ${verb} plan r${d.rev} of ${d.id} (event ${e.seq}, ${e.ts}).` +
          (d.kind === 'approve' ? ' Continue with: task.mjs advance, then implement only the approved write set.' : ` Reason: ${d.reason}. Revise the plan and ask again.`),
        `Plan r${d.rev} of ${d.id} ${verb} and recorded.`,
      );
    } catch (err) {
      out.blockPrompt(`Not recorded: ${err.message}`);
    }
  },
  (err) =>
    looksLikeDecision
      ? out.blockPrompt(`The approval hook failed (${err.message}); nothing was recorded. Run node .claude/workflow/bin/task.mjs status, or decide in your own terminal.`)
      : out.notice(`Workflow approval hook failed: ${err.message}`),
);
