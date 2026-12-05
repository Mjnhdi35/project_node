// High-confidence secret detection, shared by the PreToolUse guard and the
// quality gates. Findings never contain the secret itself: values are masked.
import path from 'node:path';

const PATTERNS = [
  ['private-key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/],
  ['aws-access-key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['anthropic-key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['openai-key', /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/],
  ['stripe-live-key', /\b[rs]k_live_[A-Za-z0-9]{20,}\b/],
  ['slack-token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['npm-token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['url-credentials', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+:([^\s@'"]{6,})@[^\s'"]+/i],
  [
    'assigned-secret',
    /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)\b["']?\s*[:=]\s*["']([^"'\s]{12,})["']/i,
  ],
];

// Values that are obviously not real secrets.
const PLACEHOLDER = /^(?:x+|\*+|\.+|<.*>|\$\{.*\}|changeme|change-me|example.*|dummy.*|test.*|fake.*|placeholder.*|your[_-].*|redacted.*|local.*|postgres|password)$/i;

const SECRET_FILE = [
  (b) => /^\.env(?:\..+)?$/.test(b) && !/^\.env\.(?:example|sample|template)$/.test(b),
  (b) => /\.(?:pem|key|p12|pfx|keystore|jks)$/i.test(b),
  (b) => /^id_(?:rsa|dsa|ecdsa|ed25519)$/.test(b),
  (b) => b === '.npmrc' || b === '.netrc' || b === '.pgpass',
];

/** True for files whose content is a secret store (.env, keys); .env.example is allowed. */
export const isSecretFile = (file) => {
  const base = path.basename(String(file).replaceAll('\\', '/'));
  return SECRET_FILE.some((t) => t(base));
};

const mask = (s) => (s.length <= 8 ? '****' : `${s.slice(0, 4)}…${s.slice(-2)} (${s.length} chars)`);

/** Scan text; returns [{ rule, line, preview }] with the secret masked. */
export function scanText(text, { maxFindings = 20 } = {}) {
  const findings = [];
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length && findings.length < maxFindings; i++) {
    const line = lines[i];
    if (line.length > 4000) continue; // minified or binary-ish line
    for (const [rule, re] of PATTERNS) {
      const m = line.match(re);
      if (!m) continue;
      const value = m[1] ?? m[0];
      if (rule === 'assigned-secret' || rule === 'url-credentials') {
        if (PLACEHOLDER.test(value) || /process\.env|import\.meta\.env|config\.get/.test(line)) continue;
      }
      findings.push({ rule, line: i + 1, preview: line.replace(value, mask(value)).trim().slice(0, 160) });
      break;
    }
  }
  return findings;
}
