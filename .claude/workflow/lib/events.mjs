// Append-only, hash-chained event log: tasks/<id>/events.jsonl.
// Every event carries the hash of the previous one, so editing, deleting or
// reordering a past event breaks the chain and `verifyChain` reports it.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson, nowIso, sha256 } from './util.mjs';

export const GENESIS = '0'.repeat(64);
const file = (taskDir) => path.join(taskDir, 'events.jsonl');

export function readEvents(taskDir) {
  const f = file(taskDir);
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l, i) => {
      try {
        return JSON.parse(l);
      } catch {
        throw new Error(`events.jsonl line ${i + 1} is not valid JSON`);
      }
    });
}

const hashOf = (e) =>
  sha256(e.prev + canonicalJson({ seq: e.seq, ts: e.ts, type: e.type, actor: e.actor, data: e.data }));

/** Actors: agent | human:prompt | human:cli | tool:gates | tool:hook */
export function appendEvent(taskDir, type, actor, data = {}) {
  const events = readEvents(taskDir);
  const problems = verifyChain(events);
  if (problems.length) throw new Error(`refusing to append: event log is damaged (${problems[0]})`);
  const last = events.at(-1);
  const e = { seq: (last?.seq ?? 0) + 1, ts: nowIso(), type, actor, data, prev: last?.hash ?? GENESIS };
  e.hash = hashOf(e);
  appendFileSync(file(taskDir), JSON.stringify(e) + '\n');
  return e;
}

/** [] when intact; otherwise one message per broken link. */
export function verifyChain(events) {
  const problems = [];
  let prev = GENESIS;
  events.forEach((e, i) => {
    if (e.seq !== i + 1) problems.push(`event ${i + 1}: seq is ${e.seq}`);
    if (e.prev !== prev) problems.push(`event ${i + 1}: prev hash does not match event ${i}`);
    if (hashOf(e) !== e.hash) problems.push(`event ${i + 1}: content does not match its hash`);
    prev = e.hash;
  });
  return problems;
}
