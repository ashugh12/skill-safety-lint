import { RULES, helpUri } from "./rules/index.js";
import { globToRegExp } from "./text.js";
import {
  DEFAULT_CONFIG, ToolError, severityRank,
  type AllowEntry, type AllowedFinding, type Config, type Finding, type Report,
  type Rule, type Severity, type Skill, type SkillResult,
} from "./types.js";

export interface LintOptions {
  rules?: readonly Rule[];
  config?: Config;
  /** Maps a file inside a skill to the path that `allow[].file` is matched against. */
  allowPath?: (skill: Skill, file: string) => string;
  /** Collects allow entries that matched, so stale ones can be reported. */
  usedAllows?: Set<AllowEntry>;
}

function compare(a: Finding, b: Finding): number {
  return (
    (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
    (a.line ?? 0) - (b.line ?? 0) ||
    (a.column ?? 0) - (b.column ?? 0) ||
    (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0) ||
    (a.message < b.message ? -1 : a.message > b.message ? 1 : 0)
  );
}

export function lintSkill(skill: Skill, options: LintOptions = {}): SkillResult {
  const config = options.config ?? DEFAULT_CONFIG;
  const rules = options.rules ?? RULES;
  const allowPath = options.allowPath ?? ((_s: Skill, file: string) => file);
  const matchers = config.allow.map((entry) => ({ entry, re: globToRegExp(entry.file) }));

  const findings: Finding[] = [];
  const allowed: AllowedFinding[] = [];

  for (const rule of rules) {
    const setting = config.rules[rule.id];
    if (setting === "off") continue;
    const severity: Severity = setting ?? rule.severity;

    let drafts;
    try {
      drafts = rule.check(skill);
    } catch (e) {
      throw new ToolError(`Rule ${rule.id} crashed on ${skill.root}: ${e instanceof Error ? e.message : String(e)}`);
    }
    for (const d of drafts) {
      const finding: Finding = { ...d, ruleId: rule.id, severity, fix: d.fix ?? rule.fix, helpUri: helpUri(rule.id) };
      const key = allowPath(skill, d.file);
      const hit = matchers.find((m) =>
        m.entry.rule === rule.id && m.re.test(key) && (m.entry.line === undefined || m.entry.line === d.line));
      if (hit) {
        options.usedAllows?.add(hit.entry);
        allowed.push({ ...finding, reason: hit.entry.reason });
      } else findings.push(finding);
    }
  }
  findings.sort(compare);
  allowed.sort(compare);
  return { root: skill.root, name: skill.name, findings, allowed, notes: [...skill.notes] };
}

export function lintSkills(skills: Skill[], options: LintOptions & { configPath?: string | null } = {}): Report {
  const config = options.config ?? DEFAULT_CONFIG;
  const usedAllows = options.usedAllows ?? new Set<AllowEntry>();
  const results = skills.map((s) => lintSkill(s, { ...options, usedAllows }));
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  let allowedCount = 0;
  for (const r of results) {
    for (const f of r.findings) counts[f.severity]++;
    allowedCount += r.allowed.length;
  }
  return {
    results,
    unusedAllows: config.allow.filter((a) => !usedAllows.has(a)),
    configPath: options.configPath ?? null,
    counts,
    allowedCount,
  };
}

/** True when the run should exit 1. */
export function shouldFail(report: Report, failOn: Severity | "never"): boolean {
  if (failOn === "never") return false;
  const threshold = severityRank(failOn);
  return report.results.some((r) => r.findings.some((f) => severityRank(f.severity) >= threshold));
}