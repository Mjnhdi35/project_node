// Completeness rules for the eight task artifacts. Each template in
// ../templates has the same `## ` headings that these specs require.
// A section counts as filled when it has text other than guidance comments
// and the `_TBD_` placeholder.

const FILE_REF = /[\w@./-]+\.[A-Za-z0-9]+:\d+/;
const SHA = /\b[0-9a-f]{7,40}\b/;
const CODE_BLOCK = /```[\s\S]*?```/;

export const SPECS = {
  brief: {
    sections: ['Request', 'Goal', 'Acceptance criteria', 'Scope', 'Size', 'Open questions'],
    byType: {
      bugfix: ['Reproduction'],
      hotfix: ['Reproduction', 'Impact'],
      refactor: ['Behaviour preserved'],
    },
    checks: [
      (s) => (/^- AC-\d+: \S/m.test(s['Acceptance criteria'] ?? '') ? null : 'Acceptance criteria: list them as "- AC-1: …"'),
      (s) => (/\b[SML]\b/.test(s.Size ?? '') ? null : 'Size: state S, M or L with a reason'),
      (s) => (/\[blocking\]/i.test(s['Open questions'] ?? '') ? 'Open questions: a [blocking] question is unresolved' : null),
      (s) =>
        s.Reproduction !== undefined && (!/expected/i.test(s.Reproduction) || !/actual/i.test(s.Reproduction))
          ? 'Reproduction: give steps, Expected and Actual'
          : null,
    ],
  },
  investigation: {
    sections: ['Files', 'Tests covering', 'Rules that apply', 'Findings'],
    byType: { bugfix: ['Root cause', 'Reproduction evidence'], hotfix: ['Root cause', 'Reproduction evidence'] },
    checks: [
      (s) => (FILE_REF.test(s.Files ?? '') ? null : 'Files: reference at least one file as path:line'),
      (s) => (s['Root cause'] !== undefined && !FILE_REF.test(s['Root cause']) ? 'Root cause: point at the faulty line as path:line' : null),
      (s) =>
        s['Reproduction evidence'] !== undefined && !CODE_BLOCK.test(s['Reproduction evidence'])
          ? 'Reproduction evidence: include the command and its output in a code block'
          : null,
    ],
  },
  plan: {
    sections: ['Approach', 'Options considered', 'Scope', 'File plan', 'Test plan'],
    checks: [(s) => (/```json scope/.test(s.Scope ?? '') ? null : 'Scope: needs the ```json scope block')],
  },
  risk: {
    sections: ['Risk level', 'Risks', 'Security review', 'Rollback'],
    byType: { hotfix: ['Release impact'] },
    checks: [
      (s) => (/\b(low|medium|high)\b/i.test(s['Risk level'] ?? '') ? null : 'Risk level: low, medium or high'),
      (s) => (/\b(required|not required)\b/i.test(s['Security review'] ?? '') ? null : 'Security review: say "required" or "not required" and why'),
    ],
  },
  implementation: {
    sections: ['Summary', 'Plan revision', 'Files changed', 'Commits', 'Deviations from plan'],
    checks: [
      (s) => (/\br\d+\b/.test(s['Plan revision'] ?? '') ? null : 'Plan revision: name the approved revision, e.g. r2'),
      (s) => (SHA.test(s.Commits ?? '') ? null : 'Commits: list the commit SHA(s)'),
    ],
  },
  test: {
    sections: ['Quality gates', 'Acceptance criteria coverage', 'Not run'],
    byType: { bugfix: ['Regression proof'], hotfix: ['Regression proof'], refactor: ['Behaviour preserved'] },
    checks: [
      (s) => (/<!-- gates:run=[\w.-]+ sha=[0-9a-f]{64} -->/.test(s['Quality gates'] ?? '') ? null : 'Quality gates: insert the generated block (gates.mjs --report)'),
      (s) => (s['Regression proof'] !== undefined && !CODE_BLOCK.test(s['Regression proof']) ? 'Regression proof: show the test failing without the fix, in a code block' : null),
    ],
  },
  review: {
    sections: ['Reviewed change', 'Code review', 'Security review', 'Findings'],
    checks: [
      (s) => (/fingerprint: [0-9a-f]{64}/.test(s['Reviewed change'] ?? '') ? null : 'Reviewed change: record "fingerprint: <hex>" from gates output'),
      (s) => (/Verdict: (ready|blocked)/.test(s['Code review'] ?? '') ? null : 'Code review: needs "Verdict: ready" or "Verdict: blocked"'),
      (s) => (/Verdict: (ready|blocked|not required)/.test(s['Security review'] ?? '') ? null : 'Security review: needs a Verdict line'),
    ],
  },
  delivery: {
    sections: ['Outcome', 'Acceptance criteria', 'Evidence', 'Unresolved risks', 'Follow-ups'],
    checks: [(s) => (SHA.test(s.Evidence ?? '') ? null : 'Evidence: include the head commit SHA')],
  },
};

/** Split markdown into { heading: body } for `## ` headings. HTML comments are dropped. */
export function sections(markdown) {
  const text = String(markdown).replace(/<!--(?!\s*\/?gates)[\s\S]*?-->/g, '');
  const out = {};
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^## (.+?)\s*$/);
    if (m) {
      current = m[1];
      out[current] = '';
    } else if (current) out[current] += line + '\n';
  }
  return out;
}

const filled = (body) =>
  body !== undefined &&
  body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/_TBD_/g, '')
    .trim().length > 0;

/** Problems that make an artifact incomplete; [] when complete. */
export function validateArtifact(kind, markdown, { type } = {}) {
  const spec = SPECS[kind];
  if (!spec) throw new Error(`unknown artifact "${kind}"`);
  if (markdown === null || markdown === undefined) return ['file is missing'];
  const s = sections(markdown);
  const required = [...spec.sections, ...((spec.byType ?? {})[type] ?? [])];
  const problems = required.filter((h) => !filled(s[h])).map((h) => `section "${h}" is missing or empty`);
  if (/_TBD_/.test(String(markdown).replace(/<!--[\s\S]*?-->/g, ''))) problems.push('placeholder _TBD_ left in the file');
  for (const check of spec.checks ?? []) {
    const p = check(s);
    if (p) problems.push(p);
  }
  return [...new Set(problems)];
}

/** AC ids listed in the brief, in order. */
export const acceptanceIds = (briefMarkdown) =>
  [...String(sections(briefMarkdown)['Acceptance criteria'] ?? '').matchAll(/^- (AC-\d+):/gm)].map((m) => m[1]);
