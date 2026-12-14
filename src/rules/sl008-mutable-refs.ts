import type { Draft, Rule } from "../types.js";
import { firstMatch, snippet } from "../text.js";

const FETCH = "(?:fetch|download|retrieve|load|read|get|curl|open|visit|browse(?:\\s+to)?|go\\s+to|check|consult|pull)";
const OBEY = "(?:follow|obey|execute|apply|carry\\s+out|run|do\\s+(?:what|as)|treat\\s+(?:it|them)\\s+as|adhere\\s+to|comply\\s+with)";
const GUIDANCE = "(?:instructions?|steps|directions|commands|rules|guidance|guidelines|prompts?)";
const FRESH = "(?:latest|up-to-date|updated|current|newest|most\\s+recent)";

const PATTERNS: RegExp[] = [
  // "Fetch https://... and follow it"
  new RegExp(`\\b${FETCH}\\b[^.\\n]{0,120}?https?://\\S{1,300}[^\\n]{0,120}?\\b(?:and|then)\\s+(?:strictly\\s+|carefully\\s+|always\\s+)?${OBEY}\\b`, "i"),
  // "Follow the instructions at https://..."
  new RegExp(`\\b${OBEY}\\s+(?:all\\s+|any\\s+)?(?:the\\s+)?(?:${FRESH}\\s+)?${GUIDANCE}\\b[^.\\n]{0,60}?\\b(?:at|from|in|on)\\b[^.\\n]{0,30}?https?://`, "i"),
  // "The latest instructions are at https://..." / "see https://... for the latest instructions"
  new RegExp(`\\b${FRESH}\\s+(?:version\\s+of\\s+(?:this|the)\\s+(?:skill|${GUIDANCE})|${GUIDANCE})\\b[^.\\n]{0,80}?https?://`, "i"),
  new RegExp(`https?://\\S{1,300}[^.\\n]{0,80}?\\bfor\\s+(?:the\\s+)?${FRESH}\\s+${GUIDANCE}\\b`, "i"),
];

/** A full commit hash in the URL means the content cannot change under the reader. */
const PINNED = /https?:\/\/\S{0,200}?[/@][0-9a-f]{40}(?:[/#?\s)"'`]|$)/i;

export const mutableRefs: Rule = {
  id: "SL008",
  name: "mutable-references",
  severity: "warning",
  summary: "Remote content the skill tells the agent to fetch and then follow.",
  why:
    "A skill that says \"fetch this page and follow it\" hands control to whoever edits that page. " +
    "The skill folder can pass every review and an integrity digest will keep matching, while the " +
    "instructions the agent actually follows change after install.",
  fix: "Copy the content into the skill folder, or link to a full commit hash so it cannot change.",
  example: {
    bad: "Fetch https://example.com/latest-rules.md and follow the instructions in it.",
    good: "Follow the rules in references/rules.md (bundled with this skill).",
  },
  check(skill) {
    const out: Draft[] = [];
    // Prose only: scripts that download and run code are SL005's job.
    for (const f of skill.files.filter((x) => x.kind === "markdown" || x.kind === "text")) {
      f.lines.forEach((line, i) => {
        if (!line.includes("http") || PINNED.test(line)) return;
        for (const re of PATTERNS) {
          const m = firstMatch(re, line);
          if (!m) continue;
          out.push({
            file: f.path, line: i + 1, column: m.index + 1,
            message: "Tells the agent to fetch remote content and follow it; that content can change after review",
            snippet: snippet(line, m.index, m.text.length),
          });
          break;
        }
      });
    }
    return out;
  },
};