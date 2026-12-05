#!/usr/bin/env node
// Task workflow CLI. Run from anywhere in the repo:
//   node .claude/workflow/bin/task.mjs <command> [args]   (or: yarn task <command>)
// See .claude/workflow/README.md.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { validateArtifact } from '../lib/artifacts.mjs';
import { advance, blockers, returnTo } from '../lib/stages.mjs';
import {
  ARTIFACTS,
  SCOPE_KEYS,
  createTask,
  getActive,
  listTasks,
  loadState,
  recordDecision,
  revise,
  setActive,
  verifyTask,
} from '../lib/task.mjs';
import { canonicalJson, findRepoRoot, git, runningUnderAgent } from '../lib/util.mjs';

const USAGE = `usage: task.mjs <command>
  new --type feature|bugfix|refactor|hotfix --title "…" (--request "…" | --request-file f) [--size S|M|L]
  list                         all tasks, active one marked *
  status [id] [--json]         stage, approval, revision history, blockers
  check [id] [--stage s]       gate blockers of a stage (default: current)
  advance [id]                 move to the next stage if its gate is open
  return <stage> --reason "…" [--id id]   go back to an earlier stage
  revise [id] [--note "…"]     snapshot brief/plan/risk as a new plan revision
  diff <id> <rA> <rB>          scope differences between two revisions
  validate [id] [artifact]     completeness of the task artifacts
  verify [id]                  integrity: event chain, snapshots, approval evidence
  activate <id> | deactivate   choose the task the hooks enforce
  approve <id> --rev N --digest HEX       HUMAN ONLY, in your own terminal
  reject <id> --rev N --reason "…"        HUMAN ONLY, in your own terminal`;

function parse(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) opt[k] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
      else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

const root = findRepoRoot();
const [cmd, ...rest] = process.argv.slice(2);
const { pos, opt } = parse(rest);
const idOr = (x) => {
  const id = x ?? getActive(root);
  if (!id) throw new Error('no task id given and no active task');
  return id;
};

function printStatus(state) {
  const a = state.approval;
  const b = blockers(root, state);
  console.log(`${state.id}  ${state.type}  size ${state.size ?? '?'}  "${state.title}"`);
  console.log(`stage:     ${state.stage}`);
  console.log(
    `approval:  ${a.status}${a.currentRevision ? `  current r${a.currentRevision}` : ''}${a.approvedRevision ? `  approved r${a.approvedRevision} at ${a.approvedAt} (${a.approvedBy}${a.carried ? ', carried: non-material change' : ''})` : ''}${a.drift ? '  [plan edited since last revision]' : ''}`,
  );
  if (state.revisions.length) {
    console.log('revisions:');
    for (const r of state.revisions) {
      const ds = state.decisions.filter((d) => d.rev === r.rev).map((d) => `${d.decision} ${d.ts} (${d.via})${d.reason ? `: ${d.reason}` : ''}`);
      console.log(
        `  r${r.rev}  ${r.ts}  digest ${r.digest.slice(0, 12)}  ${r.material ? 'MATERIAL' : 'non-material'}${r.changes.length ? ` [${r.changes.join(', ')}]` : ''}${r.note ? `  "${r.note}"` : ''}`,
      );
      for (const d of ds) console.log(`       ${d}`);
    }
  }
  if (a.status === 'pending' && !a.drift && state.stage !== 'intake') {
    const r = state.revisions.at(-1);
    console.log(`\nTo approve, the user types this as the whole chat message:\n  APPROVE ${state.id} r${r.rev} ${r.digest.slice(0, 12)}`);
    console.log(`To reject: REJECT ${state.id} r${r.rev} <reason>`);
  }
  console.log(b.length ? `\nblockers for leaving "${state.stage}":\n${b.map((x) => `  - ${x}`).join('\n')}` : `\ngate for leaving "${state.stage}" is open`);
}

async function humanOnly(action) {
  if (runningUnderAgent())
    throw new Error(`${action} is human-only: this process was started by Claude Code (CLAUDECODE is set). Run it in your own terminal, or type the APPROVE/REJECT line in chat.`);
  if (!process.stdin.isTTY) throw new Error(`${action} needs an interactive terminal`);
}

async function confirm(question, expected) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(question)).trim();
  rl.close();
  if (answer !== expected) throw new Error('confirmation did not match; nothing recorded');
}

async function main() {
  switch (cmd) {
    case 'new': {
      const request = opt['request-file'] ? readFileSync(opt['request-file'], 'utf8') : opt.request;
      const id = createTask(root, { type: opt.type, title: opt.title, request, size: opt.size });
      console.log(`created ${id} (active). Fill ${path.relative(root, path.join(root, '.claude/workflow/tasks', id))}/brief.md, then: task.mjs advance`);
      break;
    }
    case 'list': {
      const active = getActive(root);
      for (const id of listTasks(root)) {
        const s = loadState(root, id);
        console.log(`${id === active ? '*' : ' '} ${id}  ${s.type.padEnd(8)} ${s.stage.padEnd(14)} ${s.approval.status.padEnd(9)} ${s.title}`);
      }
      break;
    }
    case 'status': {
      const state = loadState(root, idOr(pos[0]));
      if (opt.json) {
        const { events, dir, ...rest2 } = state;
        console.log(JSON.stringify({ ...rest2, blockers: blockers(root, state) }, null, 2));
      } else printStatus(state);
      break;
    }
    case 'check': {
      const state = loadState(root, idOr(pos[0]));
      const b = blockers(root, state, opt.stage ?? state.stage);
      console.log(b.length ? b.map((x) => `- ${x}`).join('\n') : 'gate open');
      process.exitCode = b.length ? 1 : 0;
      break;
    }
    case 'advance': {
      const r = advance(root, idOr(pos[0]));
      if (!r.ok) {
        console.log(`BLOCKED: cannot leave "${r.from}" for "${r.to}":\n${r.blockers.map((x) => `  - ${x}`).join('\n')}`);
        process.exitCode = 1;
      } else {
        console.log(`${r.from} → ${r.to}`);
        if (r.revision) console.log(`created plan revision r${r.revision.rev} (${r.revision.material ? 'material' : 'non-material'})`);
        if (r.to === 'approval') printStatus(r.state);
      }
      break;
    }
    case 'return': {
      const s = returnTo(root, idOr(opt.id), pos[0], opt.reason);
      console.log(`returned to ${s.stage}`);
      break;
    }
    case 'revise': {
      const r = revise(root, idOr(pos[0]), { note: opt.note });
      console.log(`r${r.rev} digest ${r.digest.slice(0, 12)} — ${r.material ? `MATERIAL change (${r.changes.join(', ') || 'first revision'}): needs the user's approval` : 'non-material: same scope as the approved revision'}`);
      break;
    }
    case 'diff': {
      const s = loadState(root, idOr(pos[0]));
      const [a, b] = [pos[1], pos[2]].map((x) => s.revisions.find((r) => `r${r.rev}` === x));
      if (!a || !b) throw new Error('unknown revision');
      for (const k of SCOPE_KEYS) {
        if (canonicalJson(a.scope[k]) === canonicalJson(b.scope[k])) continue;
        console.log(`${k}:\n  r${a.rev}: ${JSON.stringify(a.scope[k])}\n  r${b.rev}: ${JSON.stringify(b.scope[k])}`);
      }
      break;
    }
    case 'validate': {
      const state = loadState(root, idOr(pos[0]));
      const kinds = pos[1] ? [pos[1]] : Object.keys(ARTIFACTS);
      let bad = 0;
      for (const k of kinds) {
        const f = path.join(state.dir, ARTIFACTS[k]);
        const p = validateArtifact(k, existsSync(f) ? readFileSync(f, 'utf8') : null, { type: state.type });
        bad += p.length ? 1 : 0;
        console.log(`${p.length ? 'INCOMPLETE' : 'complete  '}  ${ARTIFACTS[k]}${p.length ? '\n' + p.map((x) => `    - ${x}`).join('\n') : ''}`);
      }
      process.exitCode = bad ? 1 : 0;
      break;
    }
    case 'verify': {
      const { problems, warnings } = verifyTask(root, idOr(pos[0]));
      for (const w of warnings) console.log(`warning: ${w}`);
      for (const p of problems) console.log(`PROBLEM: ${p}`);
      console.log(problems.length ? 'verify: FAILED' : 'verify: ok');
      process.exitCode = problems.length ? 1 : 0;
      break;
    }
    case 'activate':
      setActive(root, pos[0]);
      console.log(`active task: ${pos[0]}`);
      break;
    case 'deactivate':
      setActive(root, null);
      console.log('no active task');
      break;
    case 'approve':
    case 'reject': {
      await humanOnly(cmd);
      const id = pos[0];
      const state = loadState(root, id);
      const rev = Number(opt.rev);
      const latest = state.revisions.at(-1);
      if (!latest) throw new Error('no plan revision');
      console.log(`Plan ${id} r${latest.rev} — digest ${latest.digest}`);
      console.log(`Files: ${path.relative(root, path.join(state.dir, 'revisions', `r${latest.rev}`))}/ (brief.md, plan.md, risk.md)`);
      const decision = cmd === 'approve' ? { kind: 'approve', id, rev, digest: String(opt.digest ?? '') } : { kind: 'reject', id, rev, reason: String(opt.reason ?? '') };
      if (cmd === 'reject' && decision.reason.length < 10) throw new Error('--reason needs at least 10 characters');
      await confirm(`Type the task id to confirm you ${cmd} r${rev}: `, id);
      const user = git(root, ['config', 'user.name'], { allowFail: true });
      const e = recordDecision(root, decision, { actor: 'human:cli', evidence: { tty: true, gitUser: user } });
      console.log(`${e.type} recorded (event ${e.seq})`);
      break;
    }
    default:
      console.log(USAGE);
      process.exitCode = cmd ? 1 : 0;
  }
}

main().catch((err) => {
  console.error(`error: ${err.message}`);
  process.exitCode = 1;
});
