export type Severity = "error" | "warning" | "info";

/** Lowest to highest. Index in this array is the rank used for --fail-on. */
export const SEVERITY_ORDER: readonly Severity[] = ["info", "warning", "error"];

export function severityRank(s: Severity): number {
  return SEVERITY_ORDER.indexOf(s);
}

export type FileKind = "markdown" | "script" | "text" | "binary";

export interface SkillFile {
  /** Path relative to the skill root, always with forward slashes. */
  path: string;
  /** File content, or null when the file is binary or too large to read. */
  text: string | null;
  bytes: number;
  kind: FileKind;
  /** `text` split into lines (CRLF and LF both handled). Empty when text is null. */
  lines: string[];
}

export interface Skill {
  root: string;
  /** Frontmatter `name` when valid, otherwise the folder name. */
  name: string;
  files: SkillFile[];
  skillMd: SkillFile | null;
  /** Parsed YAML frontmatter, or null when missing or broken. */
  frontmatter: Record<string, unknown> | null;
  frontmatterError: string | null;
  frontmatterErrorLine: number;
  /** 1-based line in SKILL.md where the body starts. */
  bodyStartLine: number;
  /** Things the loader wants a human to know (skipped symlinks, unreadable files). */
  notes: string[];
}

/** What a rule returns. The engine adds ruleId and severity. */
export interface Draft {
  file: string;
  line?: number;
  /** 1-based column (UTF-16 units, the same unit editors and SARIF use). */
  column?: number;
  message: string;
  /** The offending text, invisible characters made visible, secrets redacted. */
  snippet?: string;
  /** Overrides the rule's default one-line fix for this finding. */
  fix?: string;
}

export interface Finding extends Draft {
  ruleId: string;
  severity: Severity;
  fix: string;
  helpUri: string;
}

export interface AllowedFinding extends Finding {
  reason: string;
}

export interface Rule {
  id: string;
  name: string;
  severity: Severity;
  summary: string;
  why: string;
  fix: string;
  example: { bad: string; good: string };
  /** Pure function: no file system, no network, no clock, no randomness. */
  check(skill: Skill): Draft[];
}

export interface AllowEntry {
  rule: string;
  /** Path or glob, relative to the folder that holds .skilllintrc.json. */
  file: string;
  line?: number;
  reason: string;
}

export type RuleSetting = "off" | Severity;

export interface Config {
  failOn: Severity | "never";
  rules: Record<string, RuleSetting>;
  allow: AllowEntry[];
}

export const DEFAULT_CONFIG: Config = { failOn: "error", rules: {}, allow: [] };

export interface SkillResult {
  root: string;
  name: string;
  findings: Finding[];
  allowed: AllowedFinding[];
  notes: string[];
}

export interface Report {
  results: SkillResult[];
  /** Allow entries that matched nothing. Stale entries should be deleted. */
  unusedAllows: AllowEntry[];
  configPath: string | null;
  counts: Record<Severity, number>;
  allowedCount: number;
}

/** A problem with how the tool was invoked or configured. Exit code 2. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}