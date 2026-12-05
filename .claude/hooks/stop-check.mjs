// Stop: workflow completion checks before Claude ends its turn.
// Blocks (once) when the turn leaves unauthorised changes, or claims the work
// is done while the gate run is missing or stale. Everything else is a notice.
// Never blocks twice in a row (stop_hook_active), so it cannot loop.
import { changeViolations } from '../workflow/lib/enforce.mjs';
import { taskChanges, fingerprint } from '../workflow/lib/changes.mjs';
import { latestGateRun } from '../workflow/lib/stages.mjs';
import { getActive, loadState } from '../workflow/lib/task.mjs';
import { out, readEvent, runHook } from '../workflow/lib/hookio.mjs';
import { findRepoRoot, loadConfig } from '../workflow/lib/util.mjs';

const CLAIMS_DONE = /\b(done|complete[d]?|finished|ready (to|for) (merge|review|ship)|all (checks|tests) pass(ed)?|tests pass(ed)?)\b|hoàn thành|xong/i;

await runHook(
  async () => {
    const input = readEvent('Stop');
    const root = findRepoRoot(input.cwd);
    const id = getActive(root);
    if (!id) return;
    const state = loadState(root, id);
    const hard = [];
    const v = changeViolations(root, state);
    if (v.length) hard.push(`changes the approved plan does not cover:\n${v.map((x) => `  - ${x.file}: ${x.why}`).join('\n')}`);
    if (['implementation', 'testing', 'review', 'pr'].includes(state.stage) && CLAIMS_DONE.test(input.last_assistant_message ?? '')) {
      const g = latestGateRun(state);
      const base = loadConfig(root).base ?? 'origin/develop';
      const fp = fingerprint(root, taskChanges(root, state, base));
      if (!g?.run) hard.push('the reply says the work is done, but no quality gate run is recorded');
      else if (g.run.changes.fingerprint !== fp) hard.push(`the reply says the work is done, but files changed after gate run ${g.rec.run}`);
      else if (g.run.verdict !== 'PASS') hard.push(`the reply says the work is done, but gate run ${g.rec.run} is ${g.run.verdict}`);
    }
    if (hard.length && !input.stop_hook_active) {
      out.blockStop(`Workflow check for ${id} (stage ${state.stage}):\n- ${hard.join('\n- ')}\nReport this to the user accurately (run the gates, or say what is unverified); do not claim completion.`);
    } else if (hard.length) {
      out.notice(`Workflow: ${id} still has: ${hard.join(' | ')}`);
    }
  },
  (err) => out.notice(`Workflow stop check failed: ${err.message}. Completion was not verified.`),
);
