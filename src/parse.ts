import { parseDocument } from "yaml";
import type { FileKind, Skill, SkillFile } from "./types.js";

export function splitLines(text: string): string[] {
  return text.split(/\r\n|\n|\r/);
}

const SCRIPT_EXT = new Set([
  "sh", "bash", "zsh", "fish", "ps1", "psm1", "bat", "cmd",
  "py", "js", "mjs", "cjs", "ts", "mts", "rb", "pl", "php", "lua", "go", "rs",
]);
const MARKDOWN_EXT = new Set(["md", "markdown", "mdx"]);

export function extensionOf(path: string): string {
  const base = path.slice(path.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? "" : base.slice(dot + 1).toLowerCase();
}

export function classify(path: string, text: string | null): FileKind {
  if (text === null) return "binary";
  const ext = extensionOf(path);
  if (MARKDOWN_EXT.has(ext)) return "markdown";
  if (SCRIPT_EXT.has(ext) || text.startsWith("#!")) return "script";
  return "text";
}

export function makeFile(path: string, text: string | null, bytes: number): SkillFile {
  return { path, text, bytes, kind: classify(path, text), lines: text === null ? [] : splitLines(text) };
}

export interface ParsedFrontmatter {
  frontmatter: Record<string, unknown> | null;
  error: string | null;
  errorLine: number;
  bodyStartLine: number;
}

/** SKILL.md must start with a YAML block between two `---` lines. */
export function parseFrontmatter(lines: string[]): ParsedFrontmatter {
  const fail = (error: string, errorLine = 1, bodyStartLine = 1): ParsedFrontmatter =>
    ({ frontmatter: null, error, errorLine, bodyStartLine });

  const first = (lines[0] ?? "").replace(/^﻿/, "");
  if (first.trimEnd() !== "---") {
    return fail("SKILL.md does not start with a `---` frontmatter block");
  }
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if ((lines[i] ?? "").trimEnd() === "---") { close = i; break; }
  }
  if (close === -1) return fail("Frontmatter block is never closed with a second `---` line");

  const bodyStartLine = close + 2;
  const yamlText = lines.slice(1, close).join("\n");
  const doc = parseDocument(yamlText, { prettyErrors: true, uniqueKeys: true });
  const err = doc.errors[0];
  if (err) {
    const line = (err.linePos?.[0]?.line ?? 1) + 1; // +1: the opening --- line
    return fail(`Frontmatter is not valid YAML: ${err.message.split("\n")[0]}`, line, bodyStartLine);
  }
  const value: unknown = doc.toJS();
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return fail("Frontmatter must be a YAML mapping of `key: value` lines", 2, bodyStartLine);
  }
  return { frontmatter: value as Record<string, unknown>, error: null, errorLine: 1, bodyStartLine };
}

export interface RawFile { path: string; text: string | null; bytes: number }

/** Build a Skill from files already in memory. The loader and the playground both end here. */
export function buildSkill(root: string, raw: RawFile[], notes: string[] = []): Skill {
  const files = raw
    .map((f) => makeFile(f.path, f.text, f.bytes))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const skillMd = files.find((f) => f.path === "SKILL.md") ?? null;
  const folderName = root.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "skill";

  let parsed: ParsedFrontmatter = { frontmatter: null, error: "SKILL.md is missing", errorLine: 1, bodyStartLine: 1 };
  if (skillMd) {
    parsed = skillMd.text === null
      ? { frontmatter: null, error: "SKILL.md is not a readable text file", errorLine: 1, bodyStartLine: 1 }
      : parseFrontmatter(skillMd.lines);
  }
  const fmName = parsed.frontmatter?.["name"];
  return {
    root,
    name: typeof fmName === "string" && fmName.trim() !== "" ? fmName.trim() : folderName,
    files,
    skillMd,
    frontmatter: parsed.frontmatter,
    frontmatterError: parsed.error,
    frontmatterErrorLine: parsed.errorLine,
    bodyStartLine: parsed.bodyStartLine,
    notes,
  };
}

/** For tests and the playground: `{ "SKILL.md": "...", "scripts/x.py": "..." }`. */
export function skillFromFiles(files: Record<string, string>, root = "skill"): Skill {
  const enc = new TextEncoder();
  return buildSkill(root, Object.entries(files).map(([path, text]) => ({ path, text, bytes: enc.encode(text).length })));
}