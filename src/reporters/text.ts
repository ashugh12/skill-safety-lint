import { findRule } from "../rules/index.js";
import type { Finding, Report } from "../types.js";

export const DISCLAIMER =
  "Static checks only. A clean result does not mean a skill is safe: a harmful skill written in plain, polite language passes.";

export interface TextOptions { color?: boolean; quiet?: boolean; showAllowed?: boolean }

const CODES = { red: 31, yellow: 33, blue: 34, dim: 2, bold: 1, green: 32 } as const;

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function displayPath(root: string, file: string): string {
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  return base === "." || base === "" ? file : `${base}/${file}`;
}

export function formatText(report: Report, options: TextOptions = {}): string {
  const paint = (code: keyof typeof CODES, s: string): string => (options.color ? `\u001b[${CODES[code]}m${s}\u001b[0m` : s);
  const label = (f: Finding): string =>
    f.severity === "error" ? paint("red", "error  ") : f.severity === "warning" ? paint("yellow", "warning") : paint("blue", "info   ");
  const out: string[] = [];

  const block = (root: string, f: Finding, reason?: string): void => {
    const where = displayPath(root, f.file) + (f.line ? `:${f.line}${f.column ? `:${f.column}` : ""}` : "");
    out.push(`  ${paint("bold", where)}`);
    out.push(`    ${label(f)} ${f.ruleId} ${paint("dim", findRule(f.ruleId)?.name ?? "")}`);
    out.push(`    ${f.message}`);
    if (f.snippet) out.push(paint("dim", `    > ${f.snippet}`));
    if (reason !== undefined) out.push(`    allowed: ${reason}`);
    else if (!options.quiet) {
      out.push(`    fix:  ${f.fix}`);
      out.push(paint("dim", `    docs: ${f.helpUri}`));
    }
    out.push("");
  };

  for (const r of report.results) {
    const shown = r.findings.length + (options.showAllowed ? r.allowed.length : 0);
    if (shown === 0 && r.notes.length === 0) continue;
    out.push(`${paint("bold", r.root)}${r.name && !r.root.endsWith(r.name) ? paint("dim", `  (${r.name})`) : ""}`);
    for (const f of r.findings) block(r.root, f);
    if (options.showAllowed) for (const a of r.allowed) block(r.root, a, a.reason);
    for (const n of r.notes) out.push(paint("dim", `  note: ${n}`));
    if (r.notes.length > 0) out.push("");
  }

  for (const a of report.unusedAllows) {
    out.push(paint("yellow", `note: allow entry for ${a.rule} on "${a.file}" matched nothing. Delete it from ${report.configPath ?? ".skilllintrc.json"}.`));
  }

  const { error, warning, info } = report.counts;
  const total = error + warning + info;
  const skills = report.results.length;
  const dirty = report.results.filter((r) => r.findings.length > 0).length;
  const allowed = report.allowedCount > 0 ? ` ${plural(report.allowedCount, "finding")} allowed by ${report.configPath ?? "config"}.` : "";
  if (total === 0) {
    out.push(paint("green", `No findings in ${plural(skills, "skill")}.`) + allowed);
  } else {
    out.push(
      paint(error > 0 ? "red" : "yellow", `${plural(error, "error")}, ${plural(warning, "warning")}, ${info} info`) +
      ` in ${dirty} of ${plural(skills, "skill")}.` + allowed,
    );
  }
  out.push(paint("dim", DISCLAIMER));
  return out.join("\n") + "\n";
}