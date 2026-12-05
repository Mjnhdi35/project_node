// PostToolUse: cheap validation of what a tool just changed. No tests, no
// builds: JSON parse and `node --check` for the edited file, and a git status
// comparison against the active task's approved write set.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { changeViolations } from '../workflow/lib/enforce.mjs';
import { getActive, loadState, tasksDir } from '../workflow/lib/task.mjs';
import { out, readEvent, runHook } from '../workflow/lib/hookio.mjs';
import { findRepoRoot, relToRoot, sha256 } from '../workflow/lib/util.mjs';

await runHook(
  async () => {
    const input = readEvent('PostToolUse');
    const root = findRepoRoot(input.cwd);
    const problems = [];
    const file = input.tool_input.file_path ?? input.tool_input.notebook_path;
    if (file && relToRoot(root, file) !== null && existsSync(file)) {
      if (/\.json$/i.test(file) && !/tsconfig[^/\\]*\.json$/i.test(file)) {
        try {
          JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
        } catch (err) {
          problems.push(`${relToRoot(root, file)} is not valid JSON: ${err.message}`);
        }
      }
      if (/\.(mjs|cjs|js)$/i.test(file)) {
        try {
          execFileSync(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 10_000 });
        } catch (err) {
          problems.push(`${relToRoot(root, file)} has a syntax error: ${String(err.stderr).split('\n').slice(0, 5).join(' ').trim()}`);
        }
      }
    }
    const id = getActive(root);
    if (id) {
      const state = loadState(root, id);
      const v = changeViolations(root, state);
      if (v.length) {
        // report a given set of violations once, not after every later tool call
        const marker = path.join(tasksDir(root), '.last-violation');
        const key = sha256(JSON.stringify(v));
        const seen = existsSync(marker) && readFileSync(marker, 'utf8').trim() === key;
        if (!seen) {
          writeFileSync(marker, key);
          problems.push(
            `Task ${id}: changes the approved plan does not cover:\n${v.map((x) => `  - ${x.file}: ${x.why}`).join('\n')}\nStop and tell the user. Do not revert without asking; revise the plan (a material change needs the user's re-approval).`,
          );
        }
      }
    }
    if (problems.length) out.postBlock(problems.join('\n'));
  },
  (err) => out.notice(`Workflow post-tool check failed: ${err.message}. The change was not validated.`),
);
