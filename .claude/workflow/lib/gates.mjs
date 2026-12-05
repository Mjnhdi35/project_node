// Repository-aware quality gates. Detects the package manager(s), workspaces
// and the scripts each package defines; picks the checks a change needs; runs
// them and records command, exit code, timestamps and evidence.
//
// Status meanings (never inferred, always from what actually happened):
//   PASS            the command ran and exited 0
//   FAIL            the command ran and exited non-zero, or found problems
//   NOT_RUN         the check applies but did not run (skipped, prerequisite
//                   failed, tool missing, timeout, dry run); the reason says which
//   NOT_APPLICABLE  the package has no such script, or the change does not touch it
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { changedFiles, fingerprint, mergeBase } from './changes.mjs';
import { isSecretFile, scanText } from './secrets.mjs';
import { git, loadConfig, matchesAny, nowIso, readJsonFile, sha256, toPosix } from './util.mjs';

export const STATUSES = ['PASS', 'FAIL', 'NOT_RUN', 'NOT_APPLICABLE'];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', '.yarn', '.turbo', '.claude']);

// ------------------------------------------------------------------ detection

function pmOf(dir, fallback) {
  const pkg = existsSync(path.join(dir, 'package.json')) ? readJsonFile(path.join(dir, 'package.json')) : {};
  const field = String(pkg.packageManager ?? '').match(/^(npm|yarn|pnpm|bun)@(\d+)/);
  if (field) return { name: field[1], major: Number(field[2]), source: 'packageManager field' };
  const locks = [
    ['yarn.lock', 'yarn'],
    ['pnpm-lock.yaml', 'pnpm'],
    ['bun.lock', 'bun'],
    ['bun.lockb', 'bun'],
    ['package-lock.json', 'npm'],
  ];
  for (const [f, name] of locks) {
    if (existsSync(path.join(dir, f))) {
      const major = name === 'yarn' ? (existsSync(path.join(dir, '.yarnrc.yml')) ? 4 : 1) : null;
      return { name, major, source: f };
    }
  }
  return fallback ?? { name: 'npm', major: null, source: 'default (no lockfile)' };
}

function expandPatterns(root, patterns) {
  const dirs = new Set();
  for (const raw of patterns) {
    const pat = toPosix(raw).replace(/\/$/, '');
    if (pat.startsWith('!')) continue;
    if (!pat.includes('*')) {
      if (existsSync(path.join(root, pat, 'package.json'))) dirs.add(pat);
      continue;
    }
    const prefix = pat.slice(0, pat.indexOf('*')).replace(/\/$/, '');
    const re = new RegExp(
      '^' + pat.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]+').replace(/§/g, '.+') + '$',
    );
    const walk = (rel, depth) => {
      if (depth > 4) return;
      const abs = path.join(root, rel);
      if (!existsSync(abs)) return;
      for (const d of readdirSync(abs, { withFileTypes: true })) {
        if (!d.isDirectory() || SKIP_DIRS.has(d.name)) continue;
        const child = rel ? `${rel}/${d.name}` : d.name;
        if (re.test(child) && existsSync(path.join(root, child, 'package.json'))) dirs.add(child);
        walk(child, depth + 1);
      }
    };
    walk(prefix, 0);
  }
  return [...dirs].sort();
}

function workspacePatterns(root, pkg) {
  if (Array.isArray(pkg.workspaces)) return pkg.workspaces;
  if (Array.isArray(pkg.workspaces?.packages)) return pkg.workspaces.packages;
  const pnpm = path.join(root, 'pnpm-workspace.yaml');
  if (existsSync(pnpm)) {
    return [...readFileSync(pnpm, 'utf8').matchAll(/^\s*-\s*['"]?([^'"\n#]+?)['"]?\s*$/gm)].map((m) => m[1]);
  }
  return [];
}

/** Standalone package.json projects that are not workspaces (mixed repos). */
function standaloneProjects(root, known) {
  const found = [];
  const walk = (rel, depth) => {
    if (depth > 3) return;
    for (const d of readdirSync(path.join(root, rel || '.'), { withFileTypes: true })) {
      if (!d.isDirectory() || SKIP_DIRS.has(d.name) || d.name.startsWith('.')) continue;
      const child = rel ? `${rel}/${d.name}` : d.name;
      if (existsSync(path.join(root, child, 'package.json')) && !known.has(child)) found.push(child);
      walk(child, depth + 1);
    }
  };
  walk('', 0);
  // nested standalone projects inside workspaces are part of that workspace
  return found.filter((f) => ![...known].some((k) => k && f.startsWith(k + '/')));
}

/** Describe the repository: package managers, projects, scripts and internal dependencies. */
export function detectRepo(root, cfg = loadConfig(root).gates ?? {}) {
  const rootPkgFile = path.join(root, 'package.json');
  if (!existsSync(rootPkgFile)) {
    return { pm: null, projects: [], prettier: false, note: 'no package.json at the repository root' };
  }
  const rootPkg = readJsonFile(rootPkgFile);
  const pm = pmOf(root);
  const wsDirs = expandPatterns(root, workspacePatterns(root, rootPkg));
  const known = new Set(['', ...wsDirs]);
  const standalone = standaloneProjects(root, known);
  const scriptNames = cfg.scripts ?? {};
  const describe = (dir, kind) => {
    const pkg = readJsonFile(path.join(root, dir || '.', 'package.json'));
    const scripts = pkg.scripts ?? {};
    const checks = {};
    for (const [check, names] of Object.entries(scriptNames)) {
      const name = names.find((n) => typeof scripts[n] === 'string');
      // a script that just loops back to another workspace runner is still a real script
      checks[check] = name ?? null;
    }
    // "test" doubles as unit test only when it is not the same script as integration
    if (checks.unit && checks.unit === checks.integration) checks.unit = null;
    const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies };
    return {
      dir,
      name: pkg.name ?? (dir || '(root)'),
      kind,
      pm: kind === 'standalone' ? pmOf(path.join(root, dir), pm) : pm,
      checks,
      deps: Object.keys(deps),
    };
  };
  const projects = [...wsDirs.map((d) => describe(d, 'workspace')), ...standalone.map((d) => describe(d, 'standalone'))];
  const names = new Set(projects.map((p) => p.name));
  for (const p of projects) p.internalDeps = p.deps.filter((d) => names.has(d));
  const rootDeps = { ...rootPkg.dependencies, ...rootPkg.devDependencies };
  return {
    pm,
    root: { name: rootPkg.name ?? '(root)', scripts: Object.keys(rootPkg.scripts ?? {}) },
    projects,
    prettier: 'prettier' in rootDeps,
  };
}

// ------------------------------------------------------------------- planning

const runCommand = (pm, script) => {
  switch (pm.name) {
    case 'yarn':
    case 'pnpm':
    case 'bun':
      return [pm.name, 'run', script];
    default:
      return ['npm', 'run', script];
  }
};
const execCommand = (pm, bin, args) => {
  switch (pm.name) {
    case 'yarn':
      return pm.major >= 2 ? ['yarn', bin, ...args] : ['yarn', 'run', bin, ...args];
    case 'pnpm':
      return ['pnpm', 'exec', bin, ...args];
    case 'bun':
      return ['bunx', '--no-install', bin, ...args];
    default:
      return ['npx', '--no-install', bin, ...args];
  }
};
const auditCommand = (pm) => {
  if (pm.name === 'yarn') return pm.major >= 2 ? ['yarn', 'npm', 'audit', '--all', '--recursive', '--severity', 'high', '--json'] : ['yarn', 'audit', '--level', 'high', '--json'];
  if (pm.name === 'pnpm') return ['pnpm', 'audit', '--audit-level', 'high', '--json'];
  if (pm.name === 'npm') return ['npm', 'audit', '--audit-level=high', '--json'];
  return null;
};

/**
 * Decide which checks to run. Returns the ordered list of planned checks with
 * status NOT_APPLICABLE already set where nothing needs to run.
 */
export function planChecks(root, repo, files, { all = false, skip = [], cfg = loadConfig(root).gates ?? {} } = {}) {
  const ignore = cfg.ignoreForRelevance ?? [];
  const global = cfg.globalFiles ?? [];
  const relevant = files.filter((f) => !matchesAny(f, ignore));
  const touchesGlobal = relevant.some((f) => global.includes(f));
  const owner = (f) =>
    repo.projects
      .filter((p) => p.dir && (f === p.dir || f.startsWith(p.dir + '/')))
      .sort((a, b) => b.dir.length - a.dir.length)[0];
  const direct = new Set();
  const unowned = [];
  for (const f of relevant) {
    const p = owner(f);
    if (p) direct.add(p.name);
    else unowned.push(f);
  }
  // shared config outside any project (tsconfig.base.json, eslint.config.* …) affects everything
  const rootConfig = unowned.some((f) => matchesAny(f, cfg.rootConfig ?? []));
  const affected = new Set(all || touchesGlobal || rootConfig ? repo.projects.map((p) => p.name) : direct);
  // dependents of affected packages, transitively
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of repo.projects) {
      if (!affected.has(p.name) && p.internalDeps.some((d) => affected.has(d))) {
        affected.add(p.name);
        grew = true;
      }
    }
  }
  const why = (p) =>
    all ? '--all' : touchesGlobal || rootConfig ? 'root manifest or config changed' : direct.has(p.name) ? 'files changed in this package' : 'depends on a changed package';

  const checks = [];
  const add = (c) => checks.push({ status: null, reason: null, ...c });
  // 1. build packages that other affected packages consume, first
  const consumed = new Set(repo.projects.filter((p) => affected.has(p.name)).flatMap((p) => p.internalDeps));
  for (const p of repo.projects) {
    if (!affected.has(p.name) || !consumed.has(p.name) || !p.checks.build) continue;
    add({ id: `${p.name}:build`, project: p.name, kind: 'build', prerequisite: true, cwd: p.dir, argv: runCommand(p.pm, p.checks.build), why: 'consumed by other affected packages' });
  }
  // 2. per-project checks
  for (const p of repo.projects) {
    for (const kind of ['lint', 'typecheck', 'unit', 'integration', 'build']) {
      const id = `${p.name}:${kind}`;
      if (checks.some((c) => c.id === id)) continue;
      const script = p.checks[kind];
      const base = { id, project: p.name, kind, cwd: p.dir };
      if (!script) add({ ...base, status: 'NOT_APPLICABLE', reason: `no ${kind} script in ${p.dir}/package.json` });
      else if (!affected.has(p.name)) add({ ...base, status: 'NOT_APPLICABLE', reason: 'package not affected by the change', argv: runCommand(p.pm, script) });
      else add({ ...base, argv: runCommand(p.pm, script), why: why(p), needs: p.internalDeps.filter((d) => checks.some((c) => c.id === `${d}:build` && c.prerequisite)).map((d) => `${d}:build`) });
    }
  }
  // 3. formatting of the changed files
  const existing = files.filter((f) => existsSync(path.join(root, f)) && statSync(path.join(root, f)).isFile());
  if (!repo.prettier) add({ id: 'format', project: '(root)', kind: 'format', status: 'NOT_APPLICABLE', reason: 'prettier is not a root dependency' });
  else if (!existing.length) add({ id: 'format', project: '(root)', kind: 'format', status: 'NOT_APPLICABLE', reason: 'no changed files to check' });
  else add({ id: 'format', project: '(root)', kind: 'format', cwd: '', internal: 'format', files: existing, pm: repo.pm });
  // 4. security: secrets in changed files, and dependency audit when manifests changed
  add({ id: 'secrets', project: '(root)', kind: 'security', internal: 'secrets', files: existing });
  const manifests = files.filter((f) => /(^|\/)package\.json$/.test(f) || global.includes(f));
  const audit = repo.pm ? auditCommand(repo.pm) : null;
  if (!audit) add({ id: 'audit', project: '(root)', kind: 'security', status: 'NOT_RUN', reason: `no audit command for ${repo.pm?.name ?? 'unknown package manager'}` });
  else if (!all && !manifests.length) add({ id: 'audit', project: '(root)', kind: 'security', status: 'NOT_APPLICABLE', reason: 'no dependency manifest changed', argv: audit });
  else add({ id: 'audit', project: '(root)', kind: 'security', cwd: '', argv: audit, internal: 'audit' });

  for (const c of checks) {
    if (c.status) continue;
    const k = skip.find((s) => s === c.kind || s === c.id);
    if (k) {
      c.status = 'NOT_RUN';
      c.reason = `skipped with --skip ${k}`;
    }
  }
  return { checks, affected: [...affected], relevantFiles: relevant };
}

// -------------------------------------------------------------------- running

const quote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `"${a.replaceAll('"', '\\"')}"`);
export const commandString = (argv) => argv.map(quote).join(' ');

function exec(argv, cwd, timeoutMs, logFile) {
  return new Promise((resolve) => {
    const started = Date.now();
    let out = '';
    let timedOut = false;
    // shell is needed on Windows to resolve yarn.cmd/npm.cmd; arguments are quoted above
    const child = spawn(commandString(argv), { cwd, shell: true, env: { ...process.env, FORCE_COLOR: '0', CI: '1' } });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ exitCode: null, error: err.message, out, durationMs: Date.now() - started, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (logFile) writeFileSync(logFile, out);
      resolve({ exitCode: code, out, durationMs: Date.now() - started, timedOut });
    });
  });
}

const tail = (text, n = 25) => text.replace(/\x1b\[[0-9;]*m/g, '').trimEnd().split(/\r?\n/).slice(-n).join('\n');

/** Parse `yarn npm audit --json` (Yarn 2+) output: one JSON object per line. */
export function parseYarnAudit(out) {
  const advisories = [];
  for (const line of out.split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    try {
      const j = JSON.parse(line);
      if (j.value && j.children) advisories.push({ package: j.value, id: String(j.children.ID ?? ''), severity: j.children.Severity, issue: j.children.Issue, dependents: j.children.Dependents ?? [] });
    } catch {
      /* not a JSON line: ignored on purpose, the raw output is kept as evidence */
    }
  }
  return advisories;
}

/** { file: 'checked' | 'ignored' | 'unknown' } from Prettier's own API, or null if Prettier can't be loaded. */
function prettierFileInfo(root, files) {
  const script =
    "const p = await import('prettier'); const out = {};" +
    "for (const f of JSON.parse(process.argv[1])) { const i = await p.getFileInfo(f, { ignorePath: ['.prettierignore', '.gitignore'] });" +
    " out[f] = i.ignored ? 'ignored' : i.inferredParser ? 'checked' : 'unknown'; }" +
    'process.stdout.write(JSON.stringify(out));';
  try {
    return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(files)], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 }));
  } catch {
    return null; // caller records that classification failed
  }
}

function runSecrets(root, files) {
  const findings = [];
  for (const f of files) {
    if (isSecretFile(f)) findings.push(`${f}: secret file is part of the change`);
    const abs = path.join(root, f);
    if (statSync(abs).size > 1_000_000) continue;
    const buf = readFileSync(abs);
    if (buf.includes(0)) continue; // binary
    for (const s of scanText(buf.toString('utf8'))) findings.push(`${f}:${s.line} ${s.rule}: ${s.preview}`);
  }
  return findings;
}

/** Run planned checks in order. Mutates and returns the checks. */
export async function runChecks(root, checks, { timeoutMs, logDir, dryRun = false, auditBaseline = [] } = {}) {
  if (logDir) mkdirSync(logDir, { recursive: true });
  for (const c of checks) {
    if (c.status) continue;
    if (dryRun) {
      c.status = 'NOT_RUN';
      c.reason = 'dry run';
      continue;
    }
    const failedNeed = (c.needs ?? []).find((n) => checks.find((x) => x.id === n)?.status !== 'PASS');
    if (failedNeed) {
      c.status = 'NOT_RUN';
      c.reason = `prerequisite ${failedNeed} did not pass`;
      continue;
    }
    c.startedAt = nowIso();
    if (c.internal === 'secrets') {
      const findings = runSecrets(root, c.files);
      c.command = 'internal secret scan of changed files';
      c.exitCode = findings.length ? 1 : 0;
      c.status = findings.length ? 'FAIL' : 'PASS';
      c.evidence = { tail: findings.length ? findings.join('\n') : `${c.files.length} file(s) scanned, no secrets found` };
      c.finishedAt = nowIso();
      delete c.files;
      continue;
    }
    if (c.internal === 'format') {
      // Prettier skips ignored files silently and still says "all files formatted";
      // classify first so the evidence says what was really checked.
      const cls = prettierFileInfo(root, c.files);
      const checked = cls ? c.files.filter((f) => cls[f] === 'checked') : c.files;
      const skipped = cls ? c.files.length - checked.length : 0;
      c.note = cls ? `${checked.length} checked, ${skipped} ignored by Prettier or without a parser` : 'could not ask Prettier which files it ignores; checked all changed files';
      delete c.files;
      if (!checked.length) {
        c.status = 'NOT_APPLICABLE';
        c.reason = `all ${skipped} changed file(s) are ignored by Prettier or have no parser`;
        continue;
      }
      c.argv = execCommand(c.pm, 'prettier', ['--check', '--ignore-unknown', ...checked]);
      delete c.pm;
    }
    const logFile = logDir ? path.join(logDir, `${c.id.replace(/[^\w.-]+/g, '_')}.log`) : null;
    const r = await exec(c.argv, path.join(root, c.cwd ?? ''), timeoutMs ?? 900_000, logFile);
    c.command = commandString(c.argv);
    c.finishedAt = nowIso();
    c.durationMs = r.durationMs;
    c.exitCode = r.exitCode;
    c.evidence = { tail: tail(r.out), log: logFile ? toPosix(path.relative(root, logFile)) : null, logSha256: sha256(r.out) };
    if (r.timedOut) {
      c.status = 'NOT_RUN';
      c.reason = `timed out after ${Math.round((timeoutMs ?? 900_000) / 1000)}s`;
    } else if (r.exitCode === null) {
      c.status = 'NOT_RUN';
      c.reason = `could not start: ${r.error}`;
    } else if (/command not found|is not recognized as an internal or external command|Usage Error: Couldn't find a script/i.test(r.out) && r.exitCode !== 0) {
      c.status = 'NOT_RUN';
      c.reason = 'tool or script not found';
    } else if (c.internal === 'audit') {
      const adv = parseYarnAudit(r.out);
      const accepted = new Set(auditBaseline.map(String));
      const fresh = adv.filter((a) => !accepted.has(a.id));
      if (r.exitCode === 0) c.status = 'PASS';
      else if (adv.length && !fresh.length) {
        c.status = 'PASS';
        c.reason = `${adv.length} advisory(ies), all in the human-approved audit baseline`;
      } else {
        c.status = 'FAIL';
        c.reason = adv.length ? `${fresh.length} advisory(ies) not in the audit baseline: ${[...new Set(fresh.map((a) => a.package))].join(', ')}` : `exit code ${r.exitCode}`;
      }
    } else c.status = r.exitCode === 0 ? 'PASS' : 'FAIL';
    if (c.note && !c.reason) c.reason = c.note;
    delete c.note;
  }
  return checks;
}

export function summarize(checks) {
  const summary = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const c of checks) summary[c.status]++;
  const verdict = summary.FAIL ? 'FAIL' : summary.NOT_RUN ? 'INCOMPLETE' : 'PASS';
  return { summary, verdict };
}

/** Full gate run: detect, plan, run, and build the run record (not written). */
export async function runGates(root, { base, all = false, skip = [], dryRun = false, logDir, taskId = null, fingerprintFiles = null } = {}) {
  const cfg = loadConfig(root);
  base ??= cfg.base ?? 'origin/develop';
  const startedAt = nowIso();
  const repo = detectRepo(root, cfg.gates);
  const files = changedFiles(root, base).filter((f) => !f.startsWith('.claude/workflow/tasks/'));
  const plan = planChecks(root, repo, files, { all, skip, cfg: cfg.gates });
  const baselineFile = path.join(root, '.claude', 'workflow', 'audit-baseline.json');
  const auditBaseline = existsSync(baselineFile) ? readJsonFile(baselineFile).accepted?.map((a) => a.id) ?? [] : [];
  await runChecks(root, plan.checks, { timeoutMs: cfg.gates?.timeoutMs, logDir, dryRun, auditBaseline });
  const { summary, verdict } = summarize(plan.checks);
  const dirty = Boolean(git(root, ['status', '--porcelain'], { allowFail: true }));
  return {
    schema: 1,
    id: `g-${startedAt.replace(/[-:]/g, '').replace(/\..*$/, '')}-${sha256(startedAt + Math.random()).slice(0, 4)}`,
    task: taskId,
    startedAt,
    finishedAt: nowIso(),
    git: {
      head: git(root, ['rev-parse', 'HEAD'], { allowFail: true }),
      branch: git(root, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true }),
      base,
      mergeBase: mergeBase(root, base),
      dirty,
    },
    repo: {
      packageManager: repo.pm,
      projects: repo.projects.map((p) => ({ name: p.name, dir: p.dir, kind: p.kind, pm: p.pm.name, checks: p.checks, internalDeps: p.internalDeps })),
    },
    changes: { files, relevant: plan.relevantFiles, affected: plan.affected, fingerprint: fingerprint(root, fingerprintFiles ?? files) },
    results: plan.checks.map(({ argv, needs, prerequisite, internal, pm, files: _f, ...c }) => ({ ...c, command: c.command ?? (argv ? commandString(argv) : null) })),
    summary,
    verdict,
  };
}


/** The test-report block. It is regenerated and compared, so it can't be hand-edited. */
export function renderGatesBlock(run, runSha) {
  const rows = run.results.map(
    (r) => `| ${r.id} | ${r.status} | ${r.exitCode ?? '—'} | ${r.command ? '`' + r.command.slice(0, 120) + '`' : '—'} | ${(r.reason ?? '').replaceAll('|', '/')} |`,
  );
  return [
    `<!-- gates:run=${run.id} sha=${runSha} -->`,
    `Run \`${run.id}\` at ${run.finishedAt} on \`${run.git.head?.slice(0, 12)}\`${run.git.dirty ? ' (uncommitted changes)' : ''}, base \`${run.git.base}\`. Verdict: **${run.verdict}** (${STATUSES.map((s) => `${s} ${run.summary[s]}`).join(', ')}).`,
    '',
    '| Check | Status | Exit | Command | Note |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '<!-- /gates -->',
  ].join('\n');
}
