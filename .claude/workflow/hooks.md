# Lifecycle hooks

The hooks are configured natively in `.claude/settings.json` and implemented in `.claude/hooks/*.mjs`, using Node built-ins and `../workflow/lib`.

| Event | Script | Purpose | Cost |
| --- | --- | --- | --- |
| SessionStart (startup, resume, clear, compact) | `session-start.mjs` | Give Claude the branch, the active task, its stage, approval status and blockers, and the approval rule | reads files, 1 git call |
| UserPromptSubmit | `approval-prompt.mjs` | Record `APPROVE`/`REJECT` lines; tell Claude that casual consent is not approval | file reads |
| PreToolUse (Bash, PowerShell, Read, Grep, Write, Edit, MultiEdit, NotebookEdit) | `guard.mjs` | Dangerous commands, secret protection, workflow-record protection, the approval gate for source edits | parsing only, no spawn |
| PreToolUse (Read, Grep, Glob, Bash, PowerShell) | `block-deps-read.mjs` | Existing hook: no reading `node_modules/` or `dist/` | parsing only |
| PostToolUse (Write, Edit, MultiEdit, NotebookEdit, Bash, PowerShell) | `post-tool.mjs` | JSON parse and `node --check` of the edited file; changes the approved plan doesn't cover | ≤ 3 git calls; no tests or builds |
| Stop | `stop-check.mjs` | Block once if the turn leaves unauthorised changes, or claims "done" with a missing, failing or stale gate run | ≤ 3 git calls |

Tests, builds and audits run only through `gates.mjs`, never from a hook.

## Event schemas

Each hook validates its input before acting (`lib/hookio.mjs`): the common fields (`session_id`, `transcript_path`, `cwd`, `hook_event_name`), the event's own fields (`prompt`, `tool_name` and `tool_input`, `stop_hook_active`, `source`), and the tool-specific `tool_input` fields (`command`, `file_path`, `content`, `old_string`/`new_string`, `edits`). These shapes were captured from a live Claude Code 2.1 session; the anonymised samples are in `test/fixtures/events.sample.json`. A payload that doesn't match is an error, handled by the failure policy below.

Outputs use the documented JSON forms:

- `hookSpecificOutput.permissionDecision` `deny`/`ask` with a reason
- `decision: "block"` with `reason` for PostToolUse, UserPromptSubmit and Stop
- `additionalContext` for context
- `systemMessage` for user notices

The guard never answers `allow`. When it has no objection it prints nothing, so the normal permission rules still apply.

## Failure policy

Errors are never swallowed. Every error goes to stderr, and the hook also produces a safe response:

| Hook | On an internal error or unexpected schema |
| --- | --- |
| guard | `ask`: the user sees the error and decides. It does not allow silently, and it does not block every call. |
| approval-prompt | When the message was a decision, it blocks the message: "nothing was recorded". Otherwise it shows a notice. |
| session-start, post-tool, stop | It shows a notice to the user saying what was not checked, and does not block. |

If emitting the safe response itself fails, the hook exits 2, which blocks wherever Claude Code allows blocking. If `node` can't start at all, Claude Code reports a non-blocking hook error. In that case the guard fails **open**, which is the main reason the permission deny list in `settings.json` repeats the human-only and merge rules.

Stop blocks at most once in a row (`stop_hook_active`), so it can't loop. PostToolUse reports a given set of violations once, not after every later call.

## What the guard checks

| Area | Rules |
| --- | --- |
| Git | deny force-push, delete or direct push to `develop`/`main`; deny commit/rebase/merge on them, `--no-verify` and deleting protected branches; ask for `reset --hard`, `clean -f`, whole-tree checkout/restore, `add -A`/`.`, `stash drop/clear`, and global config or hooks-path changes; ask for the release fast-forward |
| GitHub | deny `gh pr merge --auto`/`--admin`, repo delete/archive, and API writes to protection, rulesets or merge state; ask for other merges and API writes |
| Shell | deny recursive delete of `/`, `~`, a drive root, the repository or a parent of it, `.git` and the task store; deny download-piped-to-interpreter and encoded PowerShell; ask for `Invoke-Expression` and Docker volume deletion |
| Package manager | deny `npm`, `pnpm`, `npx` and publishing |
| Secrets | deny reading or writing `.env*` (except `.env.example`), keys and `.npmrc`; deny staging them; deny writing content with a high-confidence secret pattern. Findings are masked. |
| Workflow | deny `task.mjs approve/reject` and `gates.mjs audit-baseline`; deny writing events, revisions, gate runs, `.active` or the audit baseline; deny source edits before approval, after an unrevised plan edit, or outside the approved write set |

## Limitations

- **Shell parsing is lexical.** The tokenizer handles quotes, escapes, operators, redirects, `$(…)`, backticks and nested `bash -c`/`powershell -Command`. It can't see through variables, aliases, functions, `eval`, generated scripts or a script file written first and run later. A determined agent can get past the guard this way. The PostToolUse and Stop checks then catch the resulting file changes through git, and they can't undo them.
- **Changes are found through git.** A change in an ignored file is invisible to the post-tool and stop checks.
- **The approval gate applies only to the active task.** With no active task, edits are allowed unless `config.json` sets `requireTaskForSourceEdits: true`. `swe-orchestrator` always creates a task.
- **Secret detection uses high-confidence patterns.** It catches common token formats, private keys, URL credentials and quoted assignments. It is not a substitute for a dedicated scanner.
- **Hooks load when a session starts.** The desktop app picked up changes to `settings.json` mid-session in testing, but a terminal session may need a restart, or a review in `/hooks`.
- **Subagents run the same hooks.** A subagent's Edit outside the write set is denied like the main agent's.
