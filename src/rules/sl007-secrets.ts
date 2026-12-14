import type { Draft, Rule } from "../types.js";
import { redact, textFiles, windows } from "../text.js";

const FORMATS: { label: string; re: RegExp }[] = [
  { label: "AWS access key ID", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { label: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g },
  { label: "GitHub fine-grained token", re: /\bgithub_pat_[A-Za-z0-9_]{22,255}\b/g },
  { label: "Anthropic API key", re: /\bsk-ant-[A-Za-z0-9_-]{24,255}/g },
  { label: "OpenAI API key", re: /\bsk-(?:proj-|svcacct-|admin-)[A-Za-z0-9_-]{24,255}|\bsk-[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20}\b|\bsk-[A-Za-z0-9]{48}\b/g },
  { label: "Slack token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,255}/g },
  { label: "Slack webhook URL", re: /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]{6,}\/B[A-Z0-9]{6,}\/[A-Za-z0-9]{16,}/g },
  { label: "Stripe live key", re: /\b[sr]k_live_[A-Za-z0-9]{20,255}\b/g },
  { label: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { label: "npm token", re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { label: "Hugging Face token", re: /\bhf_[A-Za-z0-9]{34,255}\b/g },
  { label: "SendGrid API key", re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g },
  { label: "GitLab token", re: /\bglpat-[A-Za-z0-9_-]{20,255}/g },
];

const PRIVATE_KEY = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/;

/** Documentation keys are not leaks: `sk-xxxxxxxx`, `AKIAIOSFODNN7EXAMPLE`, `ghp_your_token_here`. */
export function looksLikePlaceholder(token: string): boolean {
  if (/example|sample|dummy|fake|placeholder|redacted|your[_-]?|xxxx|\*\*\*\*|0000000|1234567|abcdefg|\.\.\./i.test(token)) return true;
  const body = token.replace(/^[A-Za-z]{2,10}[_-](?:[a-z]{2,8}[_-])?/, "");
  return new Set(body).size < 8;
}

export const secrets: Rule = {
  id: "SL007",
  name: "secrets",
  severity: "error",
  summary: "API keys, tokens or private keys committed inside the skill.",
  why:
    "Anything in a published skill is public for ever, including in git history. A committed key " +
    "is used by strangers within minutes. Findings show only the first and last characters, so the " +
    "linter's own output (CI logs, SARIF uploads) never becomes a second leak.",
  fix: "Revoke the key now (deleting the line is not enough), then read it from an environment variable instead.",
  example: {
    bad: "GITHUB_TOKEN = \"ghp_<36 random characters>\"",
    good: "GITHUB_TOKEN = os.environ[\"GITHUB_TOKEN\"]",
  },
  check(skill) {
    const out: Draft[] = [];
    for (const f of textFiles(skill)) {
      f.lines.forEach((line, i) => {
        if (PRIVATE_KEY.test(line)) {
          // A real key has base64 on the next line; a doc example has "..." or nothing.
          const next = (f.lines[i + 1] ?? "").trim();
          if (/^[A-Za-z0-9+/=]{40,}$/.test(next) && new Set(next).size >= 12) {
            out.push({ file: f.path, line: i + 1, message: "Private key block", snippet: "-----BEGIN ... PRIVATE KEY----- (body redacted)" });
          }
        }
        if (line.length < 16) return;
        const seen = new Set<string>();
        for (const w of windows(line)) {
          for (const fmt of FORMATS) {
            for (const m of w.text.matchAll(fmt.re)) {
              const token = m[0];
              if (seen.has(token) || looksLikePlaceholder(token)) continue;
              seen.add(token);
              out.push({
                file: f.path, line: i + 1, column: w.offset + m.index + 1,
                message: `${fmt.label} committed in the skill`,
                snippet: redact(token),
              });
            }
          }
        }
      });
    }
    return out;
  },
};