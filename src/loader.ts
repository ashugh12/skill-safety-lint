import { lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { buildSkill, type RawFile } from "./parse.js";
import { ToolError, type Skill } from "./types.js";

const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", ".venv", "venv", ".DS_Store"]);
export const MAX_READ_BYTES = 5_000_000;
export const MAX_FILES = 5_000;
const MAX_DEPTH = 12;

function looksBinary(buf: Buffer): boolean {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

function hasSkillMd(dir: string): boolean {
  try { return readdirSync(dir).some((n) => /^skill\.md$/i.test(n)); }
  catch { return false; }
}

export function discoverSkills(target: string): string[] {
  let stat;
  try { stat = statSync(target); }
  catch { throw new ToolError(`Path does not exist: ${target}`); }
  if (stat.isFile()) {
    if (/^skill\.md$/i.test(basename(target))) return [dirname(target)];
    throw new ToolError(`${target} is a file. Pass a skill folder (the folder that contains SKILL.md).`);
  }
  if (hasSkillMd(target)) return [target];

  const found: string[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > MAX_DEPTH) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); }
    catch { return; }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name)) continue;
      const child = join(dir, e.name);
      if (hasSkillMd(child)) found.push(child);
      else walk(child, depth + 1);
    }
  };
  walk(target, 0);
  return found.length > 0 ? found : [target];
}

export function loadSkill(root: string): Skill {
  const files: RawFile[] = [];
  const notes: string[] = [];
  let truncated = false;

  const walk = (dir: string, rel: string, depth: number): void => {
    if (truncated) return;
    if (depth > MAX_DEPTH) { notes.push(`Folder ${rel} is nested too deeply and was not scanned`); return; }
    let names: string[];
    try { names = readdirSync(dir).sort(); }
    catch { notes.push(`Cannot list folder ${rel || "."}`); return; }
    for (const name of names) {
      const abs = join(dir, name);
      const path = rel ? `${rel}/${name}` : name;
      let st;
      try { st = lstatSync(abs); }
      catch { notes.push(`Cannot read ${path}`); continue; }
      if (st.isSymbolicLink()) { notes.push(`Symbolic link ${path} was not followed`); continue; }
      if (st.isDirectory()) {
        if (!SKIP_DIRS.has(name)) walk(abs, path, depth + 1);
        continue;
      }
      if (!st.isFile()) continue;
      if (files.length >= MAX_FILES) {
        truncated = true;
        notes.push(`More than ${MAX_FILES} files; the rest were not scanned`);
        return;
      }
      if (st.size > MAX_READ_BYTES) {
        notes.push(`${path} is ${(st.size / 1e6).toFixed(1)} MB and was measured but not read`);
        files.push({ path, text: null, bytes: st.size });
        continue;
      }
      try {
        const buf = readFileSync(abs);
        files.push({ path, text: looksBinary(buf) ? null : buf.toString("utf8"), bytes: buf.length });
      } catch { notes.push(`Cannot read ${path}`); }
    }
  };
  walk(resolve(root), "", 0);
  return buildSkill(root, files, notes);
}

export function loadSkills(target: string): Skill[] {
  return discoverSkills(target).map(loadSkill);
}