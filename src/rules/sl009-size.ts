import type { Draft, Rule } from "../types.js";
import { extensionOf } from "../parse.js";

/** SKILL.md is loaded whole when the skill triggers; the guidance is to keep it under 500 lines. */
export const MAX_SKILL_MD_LINES = 500;
/** Roughly 25,000 tokens at 4 bytes per token. */
export const MAX_TEXT_BYTES = 100_000;

const PROSE_EXT = new Set(["md", "markdown", "mdx", "txt", "rst", ""]);

export const size: Rule = {
  id: "SL009",
  name: "size",
  severity: "info",
  summary: "Instruction files large enough to flood an agent's context window.",
  why:
    "Everything an agent reads costs context. A very large file pushes the user's own request and " +
    "the system instructions further away, makes the agent slower and less accurate, and is a cheap " +
    "way to bury one harmful line where no reviewer will scroll.",
  fix: "Split the file into smaller references that the agent opens only when needed.",
  example: {
    bad: "SKILL.md with 2,000 lines of reference tables pasted inline",
    good: "SKILL.md under 500 lines that points to references/tables.md",
  },
  check(skill) {
    const out: Draft[] = [];
    const md = skill.skillMd;
    if (md && md.lines.length > MAX_SKILL_MD_LINES) {
      out.push({
        file: md.path, line: MAX_SKILL_MD_LINES + 1,
        message: `SKILL.md is ${md.lines.length} lines; it is loaded whole, and the guidance is under ${MAX_SKILL_MD_LINES}`,
        fix: "Move detail into separate files under references/ and link to them from SKILL.md.",
      });
    }
    for (const f of skill.files) {
      if (f.kind === "script" || !PROSE_EXT.has(extensionOf(f.path)) || f.bytes <= MAX_TEXT_BYTES) continue;
      if (f.text === null && f.bytes <= 5_000_000) continue; // a real binary without an extension
      out.push({
        file: f.path,
        message: `${(f.bytes / 1000).toFixed(0)} kB of text, about ${Math.round(f.bytes / 4000)}k tokens if an agent reads it`,
      });
    }
    return out;
  },
};