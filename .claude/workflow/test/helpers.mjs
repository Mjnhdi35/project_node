// Test helpers: a throwaway git repository with the workflow installed, and
// helpers to fill artifacts and to call hooks the way Claude Code does.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const realWorkflow = path.resolve(here, '..');
export const realHooks = path.resolve(here, '..', '..', 'hooks');
export const fixtures = path.join(here, 'fixtures');

export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** A temp repo on branch feat/demo, branched from develop, with the workflow copied in. */
export function makeRepo({ files = {} } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'wf-test-'));
  git(root, 'init', '-q', '-b', 'develop');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'user.name', 'workflow-test');
  git(root, 'config', 'commit.gpgsign', 'false');
  const wf = path.join(root, '.claude', 'workflow');
  for (const d of ['lib', 'bin', 'templates']) cpSync(path.join(realWorkflow, d), path.join(wf, d), { recursive: true });
  const cfg = JSON.parse(readFileSync(path.join(realWorkflow, 'config.json'), 'utf8'));
  cfg.base = 'develop';
  writeFileSync(path.join(wf, 'config.json'), JSON.stringify(cfg, null, 2));
  cpSync(realHooks, path.join(root, '.claude', 'hooks'), { recursive: true });
  writeFileSync(path.join(root, '.gitignore'), '.claude/workflow/.runs/\n.claude/workflow/tasks/.active\n.claude/workflow/tasks/.last-violation\n.claude/workflow/tasks/*/gates/logs/\n');
  const all = { 'package.json': JSON.stringify({ name: 'fixture', private: true }), 'src/app.ts': 'export const app = 1;\n', ...files };
  for (const [f, text] of Object.entries(all)) {
    mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    writeFileSync(path.join(root, f), text);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'init');
  git(root, 'switch', '-q', '-c', 'feat/demo');
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** Env for child processes: points the tools at the temp repo. */
export const envFor = (root, extra = {}) => ({ ...process.env, CLAUDE_PROJECT_DIR: root, ...extra });

export function runCli(root, script, args, { env = {}, input } = {}) {
  const r = spawnSync(process.execPath, [path.join(root, '.claude', 'workflow', 'bin', script), ...args], {
    cwd: root,
    env: envFor(root, env),
    encoding: 'utf8',
    input,
  });
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') };
}

/** Call a hook script with a payload built from the captured real event shape. */
export function callHook(root, hook, event, fields = {}, { transcript } = {}) {
  const base = JSON.parse(readFileSync(path.join(fixtures, 'events.sample.json'), 'utf8'))[event];
  const payload = { ...base, cwd: root, transcript_path: transcript ?? path.join(root, 'transcript.jsonl'), ...fields };
  const r = spawnSync(process.execPath, [path.join(root, '.claude', 'hooks', hook)], {
    cwd: root,
    env: envFor(root),
    input: typeof fields === 'string' ? fields : JSON.stringify(payload),
    encoding: 'utf8',
  });
  let json = null;
  try {
    json = r.stdout.trim() ? JSON.parse(r.stdout) : null;
  } catch {
    json = { unparseable: r.stdout };
  }
  return { code: r.status, json, stderr: r.stderr, payload };
}

/** Write complete artifacts for a feature task. */
export function fillDecisionArtifacts(taskDir, { type = 'feature', size = 'S', ac = { 'AC-1': 'GET /x returns 200' }, writeSet = ['src/**'], riskLevel = 'low', securityReview = false, approach = 'add a handler', extra = {} } = {}) {
  const acLines = Object.entries(ac).map(([k, v]) => `- ${k}: ${v}`).join('\n');
  const typeSections =
    type === 'bugfix' || type === 'hotfix'
      ? '\n## Reproduction\n\nSteps: call GET /x. Expected: 200. Actual: 500.\n' + (type === 'hotfix' ? '\n## Impact\n\nAll users since the last release; high severity.\n' : '')
      : type === 'refactor'
        ? '\n## Behaviour preserved\n\nAll existing tests pass unchanged.\n'
        : '';
  writeFileSync(
    path.join(taskDir, 'brief.md'),
    `# Brief\n\n## Request\n\nAdd /x.\n\n## Goal\n\nClients can read x.\n\n## Acceptance criteria\n\n${acLines}\n\n## Scope\n\nIn: src. Out: docs.\n\n## Size\n\n${size}: one file.\n\n## Open questions\n\nnone\n${typeSections}`,
  );
  writeFileSync(
    path.join(taskDir, 'investigation.md'),
    `# Investigation\n\n## Files\n\n- src/app.ts:1 entry point\n\n## Tests covering\n\nnone yet\n\n## Rules that apply\n\ntesting.md\n\n## Findings\n\nsrc/app.ts:1 exports app.\n` +
      (type === 'bugfix' || type === 'hotfix' ? '\n## Root cause\n\nsrc/app.ts:1 returns the wrong value.\n\n## Reproduction evidence\n\n```\n$ curl /x\n500\n```\n' : ''),
  );
  const scope = {
    type,
    size,
    acceptance_criteria: ac,
    write_set: writeSet,
    dependencies: [],
    contracts: type === 'refactor' ? ['GET /x unchanged'] : ['GET /x -> 200'],
    data_changes: [],
    env_changes: [],
    approach,
    risk_level: riskLevel,
    security_review: securityReview,
    rollback: 'revert the commit',
    ...extra,
  };
  writeFileSync(
    path.join(taskDir, 'plan.md'),
    `# Plan\n\n## Approach\n\n${approach}\n\n## Options considered\n\nOne option.\n\n## Scope\n\n\`\`\`json scope\n${JSON.stringify(scope, null, 2)}\n\`\`\`\n\n## File plan\n\n1. src/app.ts (implementer)\n\n## Test plan\n\n${Object.keys(ac).map((k) => `- ${k}: unit test`).join('\n')}\n`,
  );
  writeFileSync(
    path.join(taskDir, 'risk.md'),
    `# Risk\n\n## Risk level\n\n${riskLevel}\n\n## Risks\n\n- none significant | low | low | tests\n\n## Security review\n\n${securityReview ? 'required: touches config' : 'not required: no security-relevant path'}\n\n## Rollback\n\nRevert the commit.\n` +
      (type === 'hotfix' ? '\n## Release impact\n\nNo unreleased commits on develop.\n' : ''),
  );
  return scope;
}
