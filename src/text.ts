import type { Skill, SkillFile } from "./types.js";

export function codePointLabel(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

const INVISIBLE = /[­؜ᅟᅠ᠎​-‏‪-‮⁠-⁤⁦-⁩ㅤ﻿ﾠ\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

/** Make invisible characters visible as <U+200B>, and control characters too. */
export function visible(s: string): string {
  return s
    .replace(INVISIBLE, (ch) => `<${codePointLabel(ch.codePointAt(0)!)}>`)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, (ch) => `<${codePointLabel(ch.charCodeAt(0))}>`);
}

/** A short, single-line excerpt centred on the match, safe to print. */
export function snippet(line: string, index = 0, length = 0, max = 140): string {
  let start = 0;
  let end = line.length;
  if (line.length > max) {
    start = Math.max(0, index - Math.floor((max - length) / 2));
    end = Math.min(line.length, start + max);
    start = Math.max(0, end - max);
  }
  const body = visible(line.slice(start, end).replace(/\t/g, " ")).trim();
  return (start > 0 ? "…" : "") + body + (end < line.length ? "…" : "");
}

/** Show enough of a secret to find it, never enough to use it. */
export function redact(secret: string): string {
  const head = secret.length >= 30 ? 6 : 4; // short keys: the fixed prefix only
  const tail = secret.length >= 30 ? secret.slice(-2) : "";
  return `${secret.slice(0, head)}…${tail} (${secret.length} chars, redacted)`;
}

export function textFiles(skill: Skill): SkillFile[] {
  return skill.files.filter((f) => f.text !== null);
}

export const WINDOW = 4000;
export const OVERLAP = 400;

export function* windows(line: string): Generator<{ text: string; offset: number }> {
  if (line.length <= WINDOW) { yield { text: line, offset: 0 }; return; }
  for (let offset = 0; offset < line.length; offset += WINDOW - OVERLAP) {
    yield { text: line.slice(offset, offset + WINDOW), offset };
    if (offset + WINDOW >= line.length) return;
  }
}

export interface LineMatch { index: number; text: string }

/** First match of `re` in a line, window by window. `re` must not be global. */
export function firstMatch(re: RegExp, line: string): LineMatch | null {
  for (const w of windows(line)) {
    const m = re.exec(w.text);
    if (m) return { index: w.offset + m.index, text: m[0] };
  }
  return null;
}

/** Turn a simple glob (`*`, `**`, `?`) into an anchored RegExp. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") { i++; out += "(?:.*/)?"; } else out += ".*";
      } else out += "[^/]*";
    } else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}