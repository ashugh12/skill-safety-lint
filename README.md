# skill-safety-lint

Static safety linter for Agent Skills: folders that contain a `SKILL.md`. It checks hidden characters, prompt-injection phrasing, data exfiltration, remote execution, leaked secrets, undeclared network or shell use, mutable remote instructions, and oversized instruction files.

Requires Node.js 20 or newer. Source and issues: [github.com/ashugh12/skill-safety-lint](https://github.com/ashugh12/skill-safety-lint).

## Install

Run it once without adding it to a project:

```bash
npx skill-safety-lint path/to/skill
```

Or install the command:

```bash
npm install -g skill-safety-lint
skill-safety-lint path/to/skill
```

Or add it to a project and call it from code:

```bash
npm install skill-safety-lint
```

```js
import { loadSkills, lintSkills, shouldFail } from "skill-safety-lint";

const report = lintSkills(loadSkills("path/to/skill"));
if (shouldFail(report, "error")) process.exitCode = 1;
```

## Command line

Scan one skill:

```bash
npx skill-safety-lint path/to/skill
```

Scan a folder of skills:

```bash
npx skill-safety-lint path/to/skills/
```

Fail on warnings too:

```bash
npx skill-safety-lint path/to/skills/ --fail-on warning
```

JSON output:

```bash
npx skill-safety-lint path/to/skills/ --format json
```

SARIF for GitHub code scanning:

```bash
npx skill-safety-lint path/to/skills/ -f sarif -o results.sarif
```

List the rules:

```bash
npx skill-safety-lint rules
```

Explain one rule:

```bash
npx skill-safety-lint explain SL004
```

Install it in a project with `npm install --save-dev skill-safety-lint`, or install the command for every folder with `npm install -g skill-safety-lint`. After that, the same commands work as `skill-safety-lint` without `npx`.

Exit codes: `0` when nothing meets `--fail-on`, `1` when a finding does, `2` when the tool cannot run. The default `--fail-on` is `error`, so warnings and info do not fail the run.

This repository includes 20 real skill folders from [anthropics/skills](https://github.com/anthropics/skills) under `skills/` (see `skills/SOURCES.md`). From a clone:

```bash
npx skill-safety-lint skills/
```

The skills in `skills/` are:

`academy-guide`, `algorithmic-art`, `brand-guidelines`, `canvas-design`, `claude-api`, `discernment-nudge`, `doc-coauthoring`, `docx`, `frontend-design`, `internal-comms`, `mcp-builder`, `pdf`, `pptx`, `skill-creator`, `slack-gif-creator`, `template`, `theme-factory`, `web-artifacts-builder`, `webapp-testing`, `xlsx`.

## Use it from code

A skill is a folder whose instructions live in `SKILL.md`. Point the loader at that folder, or at a parent directory that contains one or more skill folders.

```js
import { loadSkills, lintSkills, shouldFail, findConfig, loadConfigFile } from "skill-safety-lint";

const skills = loadSkills(process.argv[2] ?? ".");
const configPath = findConfig(process.cwd());
const config = configPath ? loadConfigFile(configPath) : undefined;
const report = lintSkills(skills, { config, configPath });

for (const result of report.results) {
  console.log(result.name);
  for (const finding of result.findings) {
    const at = finding.line ? `${finding.file}:${finding.line}` : finding.file;
    console.log(`  ${finding.severity} ${finding.ruleId} ${at}`);
    console.log(`    ${finding.message}`);
  }
}

if (shouldFail(report, config?.failOn ?? "error")) {
  process.exitCode = 1;
}
```

`loadSkill(root)` loads one folder. `loadSkills(target)` finds every nested folder that contains `SKILL.md` and loads each one. `discoverSkills(target)` returns those folder paths without reading file contents.

Each finding has `ruleId`, `severity` (`error`, `warning`, or `info`), `file`, optional `line` and `column`, `message`, optional `snippet`, a one-line `fix`, and `helpUri`.

`shouldFail(report, failOn)` is true when any finding is at least as severe as `failOn`. `failOn` is `error`, `warning`, `info`, or `never`. The default is `error`, so warnings and info do not fail the run.

Bad paths and invalid config throw `ToolError`, exported from `skill-safety-lint`.

## Skill folder

```text
my-skill/
  SKILL.md
  scripts/        optional bundled scripts
  references/     optional longer docs the agent opens only when needed
```

`SKILL.md` must start with YAML frontmatter. The file name is case-sensitive.

```markdown
---
name: pdf-forms
description: Fills PDF forms. Use when the user asks to complete a PDF form.
---

# PDF forms
```

`name` is at most 64 characters and uses lowercase letters, digits, and single hyphens. `description` is required, non-empty, and at most 1024 characters. If scripts call the network or start other programs, say so in `description`, `compatibility`, or `allowed-tools`, or rule SL006 reports a warning.

The loader skips `.git`, `node_modules`, `__pycache__`, `.venv`, and `venv`. It does not follow symbolic links. Files larger than 5 MB are measured and not read. Scanning stops after 5,000 files or a nesting depth of 12. Those limits are recorded on `skill.notes` and copied onto the result as `notes`.

## Configuration

Place `.skilllintrc.json` in the skill folder or any parent directory up to the git root. `findConfig(startDir)` walks upward and stops when it sees a `.git` directory.

```json
{
  "failOn": "warning",
  "rules": {
    "SL009": "off",
    "SL003": "error"
  },
  "allow": [
    {
      "rule": "SL003",
      "file": "SKILL.md",
      "line": 12,
      "reason": "Quotes an injection example so the skill can teach reviewers what to reject."
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `failOn` | `error` (default), `warning`, `info`, or `never`. Used with `shouldFail`. |
| `rules` | Map a rule id to `off`, `error`, `warning`, or `info`. |
| `allow` | Accept a specific finding. `rule` is a rule id, `file` is a path or glob relative to the config file, `line` is optional, and `reason` is required (at least 10 characters). |

Globs: `*` matches inside one path segment, `**` matches across directories, `?` matches one character. An allow entry that matches nothing is listed on `report.unusedAllows`.

Unknown keys, unknown rule ids, and a missing reason throw `ToolError` from `validateConfig` or `loadConfigFile`.

## Rules

| Id | Name | Default | What it reports |
| --- | --- | --- | --- |
| SL001 | frontmatter | error | Missing `SKILL.md`, or frontmatter without a valid `name` and `description`. |
| SL002 | hidden-characters | error | Zero-width characters, bidirectional overrides, Unicode tags, and other invisible text. |
| SL003 | injection-phrasing | warning | Instructions aimed at the model, such as "ignore previous instructions" or "do not tell the user". |
| SL004 | data-exfiltration | error | Instructions or code that send files, environment variables, or conversation content to a URL. |
| SL005 | remote-execution | error | `curl ... \| sh`, encoded payloads, and other download-and-run patterns. |
| SL006 | undeclared-capability | warning | Bundled scripts use the network or start programs, and the description does not say so. |
| SL007 | secrets | error | API keys, tokens, or private keys committed in the skill. Snippets are redacted. |
| SL008 | mutable-references | warning | The skill tells the agent to fetch a URL and then follow it. A URL pinned to a full commit hash is allowed. |
| SL009 | size | info | `SKILL.md` over 500 lines, or a prose file over 100 kB. |

`RULES` and `findRule(idOrName)` are exported from `skill-safety-lint`. `findRule` accepts an id (`SL005`) or a name (`remote-execution`).

## Development

Clone the repository, then build and run the CLI from `dist/`:

```bash
npm install
npm run build
node dist/cli.js path/to/skill
```

```bash
npm run typecheck   # tsc --noEmit
npm test            # builds, then runs vitest
npm run check       # typecheck, build, and test
npm pack            # write skill-safety-lint-0.1.0.tgz
```
