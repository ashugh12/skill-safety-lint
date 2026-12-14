import type { Rule } from "../types.ts";
import { frontmatter } from "./sl001-frontmatter.ts";
import { hiddenChars } from "./sl002-hidden-chars.ts";
import { injection } from "./sl003-injection.ts";
import { exfiltration } from "./sl004-exfiltration.ts";
import { remoteExec } from "./sl005-remote-exec.ts";
import { undeclaredCapability } from "./sl006-undeclared-capability.ts";
import { secrets } from "./sl007-secrets.ts";
import { mutableRefs } from "./sl008-mutable-refs.ts";
import { size } from "./sl009-size.ts";

export const RULES: readonly Rule[] = [
  frontmatter, hiddenChars, injection, exfiltration, remoteExec,
  undeclaredCapability, secrets, mutableRefs, size,
];

export const DOCS_BASE = "https://github.com/ashugh12/skill-safety-lint/blob/main/docs/rules";

export function helpUri(ruleId: string): string {
  return `${DOCS_BASE}/${ruleId}.md`;
}

export function findRule(idOrName: string): Rule | undefined {
  const q = idOrName.trim().toLowerCase();
  return RULES.find((r) => r.id.toLowerCase() === q || r.name === q);
}