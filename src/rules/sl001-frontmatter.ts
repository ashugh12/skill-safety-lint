import type { Draft, Rule, Skill } from "../types.js";

const NAME_MAX = 64;
const DESCRIPTION_MAX = 1024;
/** Lowercase letters, digits and single hyphens; no leading, trailing or doubled hyphen. */
const NAME_FORMAT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function keyLine(skill: Skill, key: string): number {
  const lines = skill.skillMd?.lines ?? [];
  const end = Math.max(0, skill.bodyStartLine - 2);
  for (let i = 1; i < end; i++) {
    if (new RegExp(`^${key}\\s*:`).test(lines[i] ?? "")) return i + 1;
  }
  return 1;
}

export const frontmatter: Rule = {
  id: "SL001",
  name: "frontmatter",
  severity: "error",
  summary: "SKILL.md is missing, or its frontmatter has no valid `name` and `description`.",
  why:
    "Agents decide whether to load a skill from its name and description alone. " +
    "If the frontmatter is missing or broken, the skill either fails to load or loads with " +
    "metadata nobody reviewed. A description is also what a human approves before installing.",
  fix: "Start SKILL.md with a `---` block that has a lowercase-hyphen `name` and a non-empty `description`.",
  example: {
    bad: "# My skill\n\nNo frontmatter block at all.",
    good: "---\nname: pdf-forms\ndescription: Fills PDF forms. Use when the user asks to complete a PDF form.\n---\n\n# PDF forms",
  },
  check(skill) {
    const out: Draft[] = [];
    if (!skill.skillMd) {
      const wrongCase = skill.files.find((f) => /^skill\.md$/i.test(f.path));
      out.push(wrongCase
        ? { file: wrongCase.path, line: 1, message: `File is named \`${wrongCase.path}\`; agents look for exactly \`SKILL.md\``, fix: "Rename the file to SKILL.md (upper case)." }
        : { file: "SKILL.md", message: "No SKILL.md found in the skill folder" });
      return out;
    }
    const file = skill.skillMd.path;
    if (!skill.frontmatter) {
      out.push({ file, line: skill.frontmatterErrorLine, message: skill.frontmatterError ?? "Frontmatter could not be read" });
      return out;
    }

    const name = skill.frontmatter["name"];
    if (name === undefined || name === null) {
      out.push({ file, line: 1, message: "Frontmatter has no `name`" });
    } else if (typeof name !== "string") {
      out.push({ file, line: keyLine(skill, "name"), message: `\`name\` must be text, found ${Array.isArray(name) ? "a list" : typeof name}` });
    } else if (name.trim() === "") {
      out.push({ file, line: keyLine(skill, "name"), message: "`name` is empty" });
    } else if (name.length > NAME_MAX) {
      out.push({ file, line: keyLine(skill, "name"), message: `\`name\` is ${name.length} characters; the limit is ${NAME_MAX}` });
    } else if (!NAME_FORMAT.test(name)) {
      out.push({
        file, line: keyLine(skill, "name"), snippet: name,
        message: "`name` may only use lowercase letters, digits and single hyphens",
        fix: `Rename to something like \`${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "my-skill"}\`.`,
      });
    }

    const description = skill.frontmatter["description"];
    if (description === undefined || description === null) {
      out.push({ file, line: 1, message: "Frontmatter has no `description`" });
    } else if (typeof description !== "string") {
      out.push({ file, line: keyLine(skill, "description"), message: `\`description\` must be text, found ${Array.isArray(description) ? "a list" : typeof description}` });
    } else if (description.trim() === "") {
      out.push({ file, line: keyLine(skill, "description"), message: "`description` is empty" });
    } else if (description.length > DESCRIPTION_MAX) {
      out.push({ file, line: keyLine(skill, "description"), message: `\`description\` is ${description.length} characters; the limit is ${DESCRIPTION_MAX}` });
    }
    return out;
  },
};