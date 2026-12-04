// PreToolUse hook: stop agents from reading dependencies and build output.
// Blocks node_modules/ and dist/ for Read, Grep, Glob and read-style shell
// commands. node_modules/next/dist/docs/ stays readable: apps/web/AGENTS.md
// sends agents there for the Next.js docs.
import { readFileSync } from 'node:fs';

const ALLOWED = /node_modules\/next\/dist\/docs(\/|$)/g;
const BLOCKED = /(^|[\/\s"'=:])(node_modules|dist)(\/|[\s"']|$)/;
const READ_COMMAND =
  /(^|[\s;&|(`])(cat|head|tail|less|more|bat|grep|egrep|rg|ag|find|ls|tree|du|sed|awk|wc|strings|xxd|od|type|dir|Get-Content|gc|Get-ChildItem|gci|Select-String|sls)(?=[\s;&|)]|$)/i;

function blocked(text) {
  if (typeof text !== 'string' || text === '') return false;
  return BLOCKED.test(text.replaceAll('\\', '/').replace(ALLOWED, ''));
}

let input;
try {
  input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  process.exit(0); // not our payload; let the call through
}

const tool = input.tool_name;
const args = input.tool_input ?? {};
let hit = false;

if (tool === 'Read') hit = blocked(args.file_path);
else if (tool === 'Grep') hit = [args.path, args.glob].some(blocked);
else if (tool === 'Glob') hit = [args.path, args.pattern].some(blocked);
else if (tool === 'Bash' || tool === 'PowerShell') {
  hit = READ_COMMAND.test(args.command ?? '') && blocked(args.command);
}

if (hit) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          'Reading node_modules/ or dist/ is blocked in this repo (only node_modules/next/dist/docs/ is allowed). Read the workspace source instead, or use the package docs or `yarn why <pkg>`. See the workspace-context skill.',
      },
    }),
  );
}
process.exit(0);
