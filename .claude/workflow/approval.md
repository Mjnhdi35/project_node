# Plan approval

A plan is approved only by a recorded human decision on its **current revision**. Nothing else authorises implementation: not a chat message such as "ok, go ahead", not an approval of an earlier revision, and not anything the agent writes.

## Records

Every task has a unique ID, `T-YYYYMMDD-xxxxxx` (date plus 24 random bits, checked against existing folders). Its `events.jsonl` holds:

| Event | Data |
| --- | --- |
| `revision_created` | revision `rN`, digest of brief/plan/risk, scope and its fingerprint, `material`, changed scope keys, note |
| `plan_approved` | revision, digest, fingerprint, actor (`human:prompt` or `human:cli`), evidence, timestamp |
| `plan_rejected` | revision, reason, actor, evidence, timestamp |

`task.mjs status` derives the approval fields from these events: status (`no_plan`, `pending`, `approved`, `rejected`), current revision, approved revision, approval timestamp, whether the approval was carried over a non-material revision, and the full revision and decision history.

## How the user decides

**In chat**, the whole message is one line:

```text
APPROVE T-20261205-a1b2c3 r2 3f9a1c2b77e0
REJECT T-20261205-a1b2c3 r2 the write set must not include main.ts
```

`task.mjs status` prints the exact line to type. The `UserPromptSubmit` hook (`.claude/hooks/approval-prompt.mjs`) checks the line against the live task and records it, or blocks the message and explains why nothing was recorded. A line is refused when:

- it is not the exact form. A second line counts too: a condition means the plan needs a new revision.
- the revision is not the current one. An approval of r1 can't authorise r2.
- the digest prefix (at least 8 hex characters) doesn't match the current revision. The user approves the content they saw, not just a number.
- the plan files were edited after the snapshot.
- the revision is already decided.

When a message sounds like consent but isn't the exact form ("ok", "looks good", "duyệt", "làm đi"), the hook tells Claude that this is not an approval and what the exact line would be.

**In a terminal**, the user can run `node .claude/workflow/bin/task.mjs approve <id> --rev N --digest HEX` (or `reject … --reason …`) in their own shell. The command refuses to run under Claude Code (when `CLAUDECODE` is set), without an interactive terminal, or unless the user retypes the task ID.

## Why the agent can't approve its own plan

| Path the agent might try | What stops it |
| --- | --- |
| Writing an `APPROVE` line in its own reply | `UserPromptSubmit` fires only for messages the user submits |
| Running `task.mjs approve` / `reject` | guard hook denies it, the permission deny list denies it, and the CLI refuses under `CLAUDECODE` and without a TTY |
| Editing `events.jsonl` or `revisions/` with Edit/Write | guard denies writes to workflow records |
| Writing them via the shell (`>>`, `node -e …`) | guard denies commands that write paths in the task store |
| Forging an event some other way | the hash chain breaks (`verify` fails), or the forged chat approval has no matching human prompt in the session transcript. The PR gate runs `verify` and the PR body shows the result. |
| Reusing an old approval after changing the plan | approval binds to the revision digest and scope fingerprint. Any scope change is material and resets the status to pending. Edits without a new revision suspend the approval. |

## Limits

Tamper evidence is not tamper proofing:

- An agent with an unrestricted shell can write a script file and run it. That can append a correctly chained `human:cli` event, which has no external evidence to check. Chat approvals are stronger: `verify` checks that the prompt appears as a user message (matching prompt ID and text hash) in the Claude Code transcript.
- The transcript is a local file. When it is missing (another machine, cleaned up), `verify` reports a problem, which blocks the pr stage: an approval that can't be checked is not evidence. The user re-attests the same revision with `task.mjs approve` in a terminal; `verify` then reports a warning naming the `human:cli` event, which carries the limit in the point above.
- A message relayed into the session by another tool or session may reach `UserPromptSubmit` like a typed one. Use the terminal path when that matters.
- A reviewer of the PR should treat `Approved plan: rN via human:prompt` and `Record integrity: ok` as evidence to check, not proof.
