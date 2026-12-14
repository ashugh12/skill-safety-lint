import type { Report } from "../types.js";
import { DISCLAIMER } from "./text.js";

export function formatJson(report: Report, version: string): string {
  return JSON.stringify({
    schemaVersion: 1,
    tool: { name: "skill-safety-lint", version },
    summary: {
      skills: report.results.length,
      skillsWithFindings: report.results.filter((r) => r.findings.length > 0).length,
      errors: report.counts.error,
      warnings: report.counts.warning,
      info: report.counts.info,
      allowed: report.allowedCount,
    },
    config: report.configPath,
    skills: report.results.map((r) => ({ path: r.root.replace(/\\/g, "/"), name: r.name, findings: r.findings, allowed: r.allowed, notes: r.notes })),
    unusedAllows: report.unusedAllows,
    disclaimer: DISCLAIMER,
  }, null, 2) + "\n";
}