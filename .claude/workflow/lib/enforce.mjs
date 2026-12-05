// Checks shared by the PostToolUse and Stop hooks: changes the plan does not
// authorise, whatever tool made them (Edit, Write, or a shell command).
import { taskChanges } from './changes.mjs';
import { approvalValid } from './task.mjs';
import { loadConfig, matchesAny } from './util.mjs';

const BEFORE = ['intake', 'requirements', 'investigation', 'design', 'risk', 'approval'];

/** [{ file, why }] for every changed path the task's approval does not cover. */
export function changeViolations(root, state) {
  if (state.chainProblems.length) return [{ file: 'events.jsonl', why: `event log damaged: ${state.chainProblems[0]}` }];
  const base = loadConfig(root).base ?? 'origin/develop';
  const changed = taskChanges(root, state, base);
  if (!changed.length) return [];
  if (BEFORE.includes(state.stage)) return changed.map((file) => ({ file, why: `changed at stage "${state.stage}", before the plan was approved` }));
  if (!approvalValid(state)) {
    const a = state.approval;
    return changed.map((file) => ({ file, why: `plan r${a.currentRevision} is ${a.drift ? 'edited since its snapshot' : a.status}` }));
  }
  const ws = state.revisions.at(-1).scope.write_set;
  return changed.filter((f) => !matchesAny(f, ws)).map((file) => ({ file, why: 'outside the approved write set' }));
}
