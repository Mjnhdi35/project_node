// A small tokenizer for Bash and PowerShell command lines. It turns a command
// string into simple commands (argv arrays plus redirect targets) so policy
// rules match on argv instead of regexes over raw text. It understands quotes,
// escapes, operators (; && || | & newline), redirections, $(…) and `…`
// substitutions, and nested `bash -c` / `powershell -Command` strings.
//
// It is NOT a full shell parser: variables, aliases, functions, eval and
// generated scripts are invisible to it. See hooks.md "Limitations".

const OPERATORS = ['&&', '||', ';;', ';', '|', '&', '\n'];

export class ParseError extends Error {}

/**
 * Split a command line into tokens. Returns { commands: [{ argv, redirects }],
 * substitutions: [string] } where substitutions are the bodies of $(…) and `…`.
 */
export function tokenize(input, { dialect = 'bash' } = {}) {
  const commands = [];
  const substitutions = [];
  const heredocs = [];
  let argv = [];
  let redirects = [];
  let cur = null; // current word, null = no word started
  let pendingRedirect = false;
  const esc = dialect === 'powershell' ? '`' : '\\';

  const endWord = () => {
    if (cur === null) return;
    if (pendingRedirect) redirects.push(cur);
    else argv.push(cur);
    pendingRedirect = false;
    cur = null;
  };
  const endCommand = () => {
    endWord();
    if (argv.length || redirects.length) commands.push({ argv, redirects });
    argv = [];
    redirects = [];
  };
  const readBalanced = (i, open, close) => {
    // returns index of matching close for `open` at s[i]
    let depth = 0;
    let q = null;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (q) {
        if (c === q) q = null;
        else if (c === esc && q === '"') j++;
        continue;
      }
      if (c === "'" || c === '"') q = c;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) return j;
    }
    throw new ParseError(`unbalanced ${open}${close}`);
  };

  const s = String(input);
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    // comments
    if (c === '#' && cur === null) {
      while (i < s.length && s[i] !== '\n') i++;
      i--;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      endWord();
      continue;
    }
    if (c === esc && dialect === 'bash' && s[i + 1] === '\n') {
      i++; // line continuation
      continue;
    }
    if (c === '`' && dialect === 'powershell' && s[i + 1] === '\n') {
      i++;
      continue;
    }
    const op = OPERATORS.find((o) => s.startsWith(o, i));
    if (op) {
      // `&` at the start of a PowerShell command is the call operator, not a separator
      if (op === '&' && dialect === 'powershell' && argv.length === 0 && cur === null) continue;
      // 2>&1 style
      if (op === '&' && pendingRedirect) {
        cur = (cur ?? '') + '&';
        continue;
      }
      endCommand();
      i += op.length - 1;
      continue;
    }
    if (c === '<' && dialect === 'bash' && s.startsWith('<<', i) && s[i + 2] !== '<') {
      // here-document: the body is data for the command, not more commands
      endWord();
      let j = i + 2;
      if (s[j] === '-') j++;
      while (s[j] === ' ' || s[j] === '\t') j++;
      const m = s.slice(j).match(/^(['"]?)([A-Za-z_][\w-]*)\1/);
      if (!m) throw new ParseError('here-document without a delimiter');
      const quoted = m[1] !== '';
      const delim = m[2];
      const lineEnd = s.indexOf('\n', j);
      if (lineEnd < 0) throw new ParseError('here-document without a body');
      const rest = s.slice(lineEnd + 1);
      const close = rest.search(new RegExp(`^[\\t]*${delim}[ \\t]*$`, 'm'));
      if (close < 0) throw new ParseError(`here-document ${delim} is not terminated`);
      const body = rest.slice(0, close);
      heredocs.push({ body, quoted, command: commands.length });
      if (!quoted) for (const sub of body.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) substitutions.push(sub[1] ?? sub[2]);
      // keep parsing the rest of the command line, then resume after the terminator
      const after = lineEnd + 1 + close + rest.slice(close).indexOf('\n');
      const tail = s.slice(j + m[0].length, lineEnd);
      const restOfLine = tokenize(tail, { dialect });
      for (const w of restOfLine.commands[0]?.argv ?? []) argv.push(w);
      for (const r of restOfLine.commands[0]?.redirects ?? []) redirects.push(r);
      substitutions.push(...restOfLine.substitutions);
      for (const extra of restOfLine.commands.slice(1)) {
        endCommand();
        commands.push(extra);
      }
      endCommand();
      i = after < lineEnd + 1 + close ? s.length : after;
      continue;
    }
    if (c === '>' || (c === '<' && dialect === 'bash')) {
      // a digit word right before is an fd: 2>
      if (cur !== null && /^\d$/.test(cur)) cur = null;
      endWord();
      if (s[i + 1] === '>') i++;
      if (s[i + 1] === '&') {
        i++;
        // >&2 : fd duplication, no file target
        while (/\d/.test(s[i + 1] ?? '')) i++;
        continue;
      }
      pendingRedirect = true;
      continue;
    }
    if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) throw new ParseError('unterminated single quote');
      cur = (cur ?? '') + s.slice(i + 1, end);
      i = end;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let word = '';
      for (; j < s.length && s[j] !== '"'; j++) {
        if (s[j] === esc && j + 1 < s.length) {
          word += s[++j];
          continue;
        }
        if (s[j] === '$' && s[j + 1] === '(') {
          const end = readBalanced(j + 1, '(', ')');
          substitutions.push(s.slice(j + 2, end));
          word += s.slice(j, end + 1);
          j = end;
          continue;
        }
        if (s[j] === '`' && dialect === 'bash') {
          const end = s.indexOf('`', j + 1);
          if (end < 0) throw new ParseError('unterminated backtick');
          substitutions.push(s.slice(j + 1, end));
          j = end;
          continue;
        }
        word += s[j];
      }
      if (j >= s.length) throw new ParseError('unterminated double quote');
      cur = (cur ?? '') + word;
      i = j;
      continue;
    }
    if (c === '$' && s[i + 1] === '(') {
      const end = readBalanced(i + 1, '(', ')');
      substitutions.push(s.slice(i + 2, end));
      cur = (cur ?? '') + s.slice(i, end + 1);
      i = end;
      continue;
    }
    if (c === '`' && dialect === 'bash') {
      const end = s.indexOf('`', i + 1);
      if (end < 0) throw new ParseError('unterminated backtick');
      substitutions.push(s.slice(i + 1, end));
      i = end;
      continue;
    }
    if ((c === '(' || c === ')' || c === '{' || c === '}') && cur === null) {
      endCommand(); // subshells and blocks: treat as separators
      continue;
    }
    if (c === esc && dialect === 'bash' && i + 1 < s.length) {
      cur = (cur ?? '') + s[++i];
      continue;
    }
    cur = (cur ?? '') + c;
  }
  endCommand();
  for (const h of heredocs) if (commands[h.command]) commands[h.command].heredoc = h.body;
  return { commands, substitutions, heredocs };
}

const WRAPPERS = new Set(['sudo', 'time', 'command', 'exec', 'nohup', 'env', 'xargs', 'nice', 'builtin', 'call', 'start']);
const SHELLS = {
  bash: ['-c'],
  sh: ['-c'],
  zsh: ['-c'],
  dash: ['-c'],
  'bash.exe': ['-c'],
  powershell: ['-command', '-c', '-encodedcommand', '-e', '-ec'],
  'powershell.exe': ['-command', '-c', '-encodedcommand', '-e', '-ec'],
  pwsh: ['-command', '-c', '-encodedcommand', '-e', '-ec'],
  'pwsh.exe': ['-command', '-c', '-encodedcommand', '-e', '-ec'],
  cmd: ['/c', '/k'],
  'cmd.exe': ['/c', '/k'],
};

export const programName = (word) =>
  String(word)
    .replaceAll('\\', '/')
    .split('/')
    .pop()
    .toLowerCase();

/** Drop wrappers (sudo, env, VAR=x …) so argv[0] is the real program. */
export function unwrap(argv) {
  let a = [...argv];
  for (;;) {
    if (!a.length) return a;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(a[0])) a = a.slice(1);
    else if (WRAPPERS.has(programName(a[0]))) {
      a = a.slice(1);
      while (a.length && a[0].startsWith('-')) a = a.slice(1);
    } else return a;
  }
}

/**
 * Every simple command in a command line, including those inside
 * substitutions and nested shell strings. Each entry: { argv, redirects, encoded }.
 * `encoded` is true for powershell -EncodedCommand, whose body is opaque.
 * `heredoc` is the here-document body fed to the command, if any.
 */
export function allCommands(input, { dialect = 'bash', depth = 0 } = {}) {
  if (depth > 4) throw new ParseError('command nesting too deep');
  const { commands, substitutions } = tokenize(input, { dialect });
  const out = [];
  for (const cmd of commands) {
    const argv = unwrap(cmd.argv);
    out.push({ argv, redirects: cmd.redirects, encoded: false, heredoc: cmd.heredoc ?? null });
    const prog = programName(argv[0] ?? '');
    // a here-document fed to a shell is more commands
    if (cmd.heredoc && ['bash', 'sh', 'zsh', 'dash'].includes(prog) && !argv.slice(1).some((a) => !a.startsWith('-')))
      out.push(...allCommands(cmd.heredoc, { dialect: 'bash', depth: depth + 1 }));
    const flags = SHELLS[prog];
    if (!flags) continue;
    const idx = argv.findIndex((w, k) => k > 0 && flags.includes(w.toLowerCase()));
    if (idx < 0) continue;
    const flag = argv[idx].toLowerCase();
    if (['-encodedcommand', '-e', '-ec'].includes(flag)) {
      out.push({ argv: [], redirects: [], encoded: true });
      continue;
    }
    const body = argv.slice(idx + 1).join(' ');
    const inner = prog.startsWith('powershell') || prog.startsWith('pwsh') ? 'powershell' : 'bash';
    out.push(...allCommands(body, { dialect: inner, depth: depth + 1 }));
  }
  for (const sub of substitutions) out.push(...allCommands(sub, { dialect, depth: depth + 1 }));
  return out;
}
