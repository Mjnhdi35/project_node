// PreToolUse guard: dangerous commands, secret protection, workflow records,
// and the plan-approval gate for source edits.
// Failure policy: an internal error or an unexpected event schema answers
// "ask", so the user decides; it never silently allows or blocks everything.
import { evaluateCommand, evaluateRead, evaluateWrite } from '../workflow/lib/policy.mjs';
import { getActive, loadState } from '../workflow/lib/task.mjs';
import { out, readEvent, runHook } from '../workflow/lib/hookio.mjs';
import { currentBranch, findRepoRoot, loadConfig } from '../workflow/lib/util.mjs';

await runHook(
  async () => {
    const input = readEvent('PreToolUse');
    const root = findRepoRoot(input.cwd);
    const cfg = loadConfig(root);
    const t = input.tool_input;
    let v;
    switch (input.tool_name) {
      case 'Bash':
      case 'PowerShell':
        v = evaluateCommand(t.command, {
          dialect: input.tool_name === 'PowerShell' ? 'powershell' : 'bash',
          root,
          cwd: input.cwd,
          branch: currentBranch(root),
          protectedBranches: cfg.protectedBranches,
        });
        break;
      case 'Read':
        v = evaluateRead(t.file_path);
        break;
      case 'Grep':
        v = evaluateRead(t.path);
        break;
      case 'Write':
      case 'Edit':
      case 'MultiEdit':
      case 'NotebookEdit': {
        const file = t.file_path ?? t.notebook_path;
        const content =
          input.tool_name === 'Write' ? t.content : input.tool_name === 'Edit' ? t.new_string : input.tool_name === 'MultiEdit' ? t.edits.map((e) => e.new_string ?? '').join('\n') : (t.new_source ?? '');
        const id = getActive(root);
        let active = null;
        if (id) active = loadState(root, id); // a damaged task throws → "ask" via the error policy
        v = evaluateWrite(file, content, { root, active, config: cfg });
        break;
      }
      default:
        return; // tools this guard does not cover
    }
    out.pre(v.decision, v.reasons.join(' '));
  },
  (err) => out.pre('ask', `The workflow guard could not check this call (${err.message}). Approve only if you are sure it is safe.`),
);
