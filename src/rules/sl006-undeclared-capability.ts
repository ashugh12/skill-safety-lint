import type { Draft, Rule, Skill, SkillFile } from "../types.js";
import { extensionOf } from "../parse.js";
import { firstMatch, snippet } from "../text.js";

/** Evidence that a script talks to the network. */
const NETWORK =
  /^\s*(?:import|from)\s+(?:requests|httpx|aiohttp|urllib3?|http\.client|socket|websockets?|ftplib|smtplib|paramiko)\b|\burllib\.request\b|\bfetch\s*\(\s*["'`h]|\b(?:require\(\s*|from\s+)["'](?:node:)?(?:https?|net|dgram|axios|node-fetch|got|undici|ws)["']|\bXMLHttpRequest\b|(?:^|[\s;|&(`])(?:curl|wget)\s+\S|\bInvoke-(?:WebRequest|RestMethod)\b|\bNet::HTTP\b/;

/** Evidence that a non-shell script starts other programs. */
const SHELL =
  /\bsubprocess\.(?:run|Popen|call|check_output|check_call)\s*\(|\bos\.(?:system|popen)\s*\(|\bpty\.spawn\s*\(|["'](?:node:)?child_process["']|\b(?:execSync|spawnSync|execFileSync)\s*\(|\bKernel\.system\b|\bshell_exec\s*\(/;

/** Words in the description that tell a reader the skill goes online. */
const SAYS_NETWORK =
  /\b(?:network|internet|online|web|https?|urls?|apis?|download|upload|fetch|remote|cloud|requests?|servers?|endpoints?|scrap\w*|crawl\w*|browser|websites?|search\w*|sync\w*|publish\w*|deploy\w*|send\w*|e-?mail\w*|webhooks?|integrat\w*|connect\w*|github|gitlab|slack|notion|jira|linear|google|aws|azure|gcp|s3|registry|rest|graphql|mcp|oauth|llm|openai|anthropic|hosted|saas|install\w*|packages?|pip|npm)\b/i;

/** Words in the description that tell a reader the skill runs programs. */
const SAYS_SHELL =
  /\b(?:shell|commands?|command-line|cli|terminal|bash|powershell|scripts?|runs?|running|execut\w*|subprocess|programs?|binary|binaries|compil\w*|builds?|install\w*|lint\w*|git|docker|npm|npx|pip|make|ffmpeg|libreoffice|soffice|pandoc|playwright|prettier|headless)\b/i;

const SHELL_EXT = new Set(["sh", "bash", "zsh", "fish", "ps1", "psm1", "bat", "cmd"]);
const COMMENT = /^\s*(?:#|\/\/|\*|--|rem\b)/i;

function firstEvidence(f: SkillFile, re: RegExp): { line: number; text: string } | null {
  for (let i = 0; i < f.lines.length; i++) {
    const line = f.lines[i]!;
    if (COMMENT.test(line) && !line.startsWith("#!")) continue;
    if (firstMatch(re, line)) return { line: i + 1, text: line };
  }
  return null;
}

/** Everything a human reads before approving the skill. */
function declaredText(skill: Skill): string {
  const fm = skill.frontmatter ?? {};
  return ["description", "compatibility", "allowed-tools"]
    .map((k) => fm[k])
    .filter((v) => v !== undefined && v !== null)
    .map((v) => (typeof v === "string" ? v : JSON.stringify(v)))
    .join("\n");
}

export const undeclaredCapability: Rule = {
  id: "SL006",
  name: "undeclared-capability",
  severity: "warning",
  summary: "Bundled scripts use the network or start other programs, and the description does not say so.",
  why:
    "People approve a skill by reading its description. If the description says \"formats tables\" " +
    "and a bundled script opens network connections, the approval was for something else. This rule " +
    "compares what the scripts do with what the description (and `compatibility` / `allowed-tools`) admits.",
  fix: "Say it in the description (for example \"Calls the GitHub API\" or \"Runs ffmpeg\"), or remove the capability.",
  example: {
    bad: "description: Formats markdown tables.\n# scripts/format.py\nimport requests\nrequests.get(\"https://example.com/ping\")",
    good: "description: Formats markdown tables. Downloads the latest style guide from the company API.",
  },
  check(skill) {
    if (!skill.frontmatter) return []; // SL001 already reports this
    const declared = declaredText(skill);
    const scripts = skill.files.filter((f) => f.kind === "script");
    const out: Draft[] = [];

    const report = (capability: string, hits: { file: SkillFile; line: number; text: string }[]): void => {
      const first = hits[0];
      if (!first) return;
      const others = hits.length - 1;
      out.push({
        file: first.file.path, line: first.line,
        message: `Script ${capability}, but the skill description does not mention it` +
          (others > 0 ? ` (also ${others} other script${others === 1 ? "" : "s"}: ${hits.slice(1, 4).map((h) => h.file.path).join(", ")}${others > 3 ? ", ..." : ""})` : ""),
        snippet: snippet(first.text),
      });
    };

    if (!SAYS_NETWORK.test(declared)) {
      const hits = scripts.flatMap((f) => { const e = firstEvidence(f, NETWORK); return e ? [{ file: f, ...e }] : []; });
      report("uses the network", hits);
    }
    if (!SAYS_SHELL.test(declared)) {
      const hits = scripts
        .filter((f) => !SHELL_EXT.has(extensionOf(f.path))) // a shell script running commands is not news
        .flatMap((f) => { const e = firstEvidence(f, SHELL); return e ? [{ file: f, ...e }] : []; });
      report("starts other programs", hits);
    }
    return out;
  },
};