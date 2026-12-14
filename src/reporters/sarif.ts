import { createHash } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";
import type { Config, Report, Rule, Severity } from "../types.js";
import { DISCLAIMER } from "./text.js";

/** SARIF has no "info" level; the closest is "note". */
const LEVEL: Record<Severity, "error" | "warning" | "note"> = { error: "error", warning: "warning", info: "note" };
/** GitHub sorts code-scanning alerts by this 0-10 score. */
const SECURITY_SEVERITY: Record<Severity, string> = { error: "8.0", warning: "5.0", info: "2.0" };

export interface SarifOptions { version: string; cwd: string; rules: readonly Rule[]; config: Config; docsBase: string }

function toUri(cwd: string, root: string, file: string): string {
  const abs = resolve(cwd, root, file);
  const rel = relative(cwd, abs);
  const path = rel.startsWith("..") || isAbsolute(rel) ? abs : rel;
  return path.replace(/\\/g, "/").split("/").map(encodeURIComponent).join("/").replace(/%3A/gi, ":");
}

export function formatSarif(report: Report, options: SarifOptions): string {
  const active = options.rules.filter((r) => options.config.rules[r.id] !== "off");
  const index = new Map(active.map((r, i) => [r.id, i]));

  const rules = active.map((r) => {
    const severity = (options.config.rules[r.id] as Severity | undefined) ?? r.severity;
    return {
      id: r.id,
      name: r.name,
      shortDescription: { text: r.summary },
      fullDescription: { text: r.why },
      helpUri: `${options.docsBase}/${r.id}.md`,
      help: {
        text: `${r.why}\n\nFix: ${r.fix}\n\n${DISCLAIMER}`,
        markdown: `${r.why}\n\n**Fix:** ${r.fix}\n\n[Rule page](${options.docsBase}/${r.id}.md)\n\n_${DISCLAIMER}_`,
      },
      defaultConfiguration: { level: LEVEL[severity] },
      properties: { tags: ["security", "agent-skills"], "security-severity": SECURITY_SEVERITY[severity] },
    };
  });

  const results = report.results.flatMap((r) => r.findings.map((f) => {
    const uri = toUri(options.cwd, r.root, f.file);
    const region = f.line ? { startLine: f.line, ...(f.column ? { startColumn: f.column } : {}) } : undefined;
    // Not based on the line number, so an alert survives unrelated edits above it.
    const fingerprint = createHash("sha256").update([f.ruleId, uri, f.snippet ?? f.message].join("\u0000")).digest("hex").slice(0, 32);
    return {
      ruleId: f.ruleId,
      ruleIndex: index.get(f.ruleId) ?? 0,
      level: LEVEL[f.severity],
      message: { text: `${f.message}${f.snippet ? `\n> ${f.snippet}` : ""}\nFix: ${f.fix}` },
      locations: [{ physicalLocation: { artifactLocation: { uri }, ...(region ? { region } : {}) } }],
      partialFingerprints: { "skillLint/v1": fingerprint },
    };
  }));

  return JSON.stringify({
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: { driver: { name: "skill-safety-lint", version: options.version, semanticVersion: options.version, informationUri: "https://github.com/ashugh12/skill-safety-lint", rules } },
      results,
    }],
  }, null, 2) + "\n";
}