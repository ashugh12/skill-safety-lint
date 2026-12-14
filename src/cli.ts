#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CONFIG_FILE, findConfig, loadConfigFile } from "./config.js";
import { lintSkills, shouldFail } from "./engine.js";
import { loadSkills } from "./loader.js";
import { formatJson } from "./reporters/json.js";
import { formatSarif } from "./reporters/sarif.js";
import { DISCLAIMER, formatText } from "./reporters/text.js";
import { DOCS_BASE, RULES, findRule, helpUri } from "./rules/index.js";
import { DEFAULT_CONFIG, SEVERITY_ORDER, ToolError, type Config, type Severity } from "./types.js";

const HELP = `skill-safety-lint: static safety linter for Agent Skills (SKILL.md folders)

Usage
  skill-safety-lint [path...]            scan a skill folder, or a folder of skills (default: .)
  skill-safety-lint rules                list rules with ids and severities
  skill-safety-lint explain <rule>       why a rule matters and how to fix it (e.g. SL004)

Options
  -f, --format <text|json|sarif>  output format (default: text)
  -o, --output <file>             write the report to a file instead of the screen
      --fail-on <level>           error | warning | info | never (default: error, or config)
  -c, --config <file>             use this config file
      --no-config                 ignore any ${CONFIG_FILE}
      --show-allowed              also list findings that the config allows
  -q, --quiet                     leave out fix and docs lines
      --no-color                  plain text
  -v, --version
  -h, --help

Config
  ${CONFIG_FILE} is read from the folder you run skill-safety-lint in (or a parent, up to
  the repository root). It is never read from inside a scanned skill, so a skill
  cannot switch off its own findings.

Exit codes
  0 clean   1 findings at or above --fail-on   2 the tool could not run

${DISCLAIMER}
`;

function version(): string {
  try {
    const pkg = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
    return (JSON.parse(readFileSync(pkg, "utf8")) as { version: string }).version;
  } catch { return "0.0.0"; }
}

function listRules(json: boolean): string {
  if (json) {
    return JSON.stringify(RULES.map((r) => ({ id: r.id, name: r.name, severity: r.severity, summary: r.summary, fix: r.fix, helpUri: helpUri(r.id) })), null, 2) + "\n";
  }
  const width = Math.max(...RULES.map((r) => r.name.length));
  return RULES.map((r) => `${r.id}  ${r.severity.padEnd(7)}  ${r.name.padEnd(width)}  ${r.summary}`).join("\n") + "\n";
}

function explain(id: string | undefined): string {
  const rule = id ? findRule(id) : undefined;
  if (!rule) throw new ToolError(`Unknown rule "${id ?? ""}". Run \`skill-safety-lint rules\` to see the list.`);
  return [
    `${rule.id} ${rule.name} (${rule.severity})`,
    "",
    rule.summary,
    "",
    `Why it matters\n  ${rule.why}`,
    "",
    `Flagged\n${rule.example.bad.split("\n").map((l) => `  ${l}`).join("\n")}`,
    "",
    `Not flagged\n${rule.example.good.split("\n").map((l) => `  ${l}`).join("\n")}`,
    "",
    `Fix\n  ${rule.fix}`,
    "",
    `Allow one finding (a reason is required), in ${CONFIG_FILE}\n  { "allow": [{ "rule": "${rule.id}", "file": "path/to/file", "reason": "why this is acceptable" }] }`,
    "",
    `More: ${helpUri(rule.id)}`,
    "",
  ].join("\n");
}

function run(argv: string[]): number {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        format: { type: "string", short: "f", default: "text" },
        output: { type: "string", short: "o" },
        "fail-on": { type: "string" },
        config: { type: "string", short: "c" },
        "no-config": { type: "boolean", default: false },
        "show-allowed": { type: "boolean", default: false },
        quiet: { type: "boolean", short: "q", default: false },
        "no-color": { type: "boolean", default: false },
        version: { type: "boolean", short: "v", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (e) {
    throw new ToolError(`${e instanceof Error ? e.message : String(e)}\nRun \`skill-safety-lint --help\` for usage.`);
  }
  const { values, positionals } = parsed;
  const ver = version();

  if (values.help) { process.stdout.write(HELP); return 0; }
  if (values.version) { process.stdout.write(`${ver}\n`); return 0; }

  const format = values.format ?? "text";
  if (!["text", "json", "sarif"].includes(format)) throw new ToolError(`--format must be text, json or sarif (got "${format}")`);

  if (positionals[0] === "rules" && positionals.length === 1) { process.stdout.write(listRules(format === "json")); return 0; }
  if (positionals[0] === "explain") { process.stdout.write(explain(positionals[1])); return 0; }

  // Config: explicit file, else nearest one above the current directory. Never from the scanned folder.
  const cwd = process.cwd();
  let config: Config = DEFAULT_CONFIG;
  let configPath: string | null = null;
  if (values.config && values["no-config"]) throw new ToolError("Use either --config or --no-config, not both");
  if (values.config) {
    configPath = resolve(values.config);
    config = loadConfigFile(configPath);
  } else if (!values["no-config"]) {
    configPath = findConfig(cwd);
    if (configPath) config = loadConfigFile(configPath);
  }
  const configDir = configPath ? dirname(configPath) : cwd;

  const failOn = (values["fail-on"] ?? config.failOn) as Severity | "never";
  if (failOn !== "never" && !SEVERITY_ORDER.includes(failOn)) throw new ToolError(`--fail-on must be error, warning, info or never (got "${failOn}")`);

  const targets = positionals.length > 0 ? positionals : ["."];
  const skills = targets.flatMap(loadSkills);
  for (const s of skills) {
    const own = resolve(s.root, CONFIG_FILE);
    if (existsSync(own) && own !== configPath) {
      s.notes.push(`This skill ships its own ${CONFIG_FILE}. It was ignored: config is only read from where you run skill-safety-lint.`);
    }
  }

  const report = lintSkills(skills, {
    config,
    configPath: configPath ? relative(cwd, configPath).replace(/\\/g, "/") || CONFIG_FILE : null,
    allowPath: (skill, file) => relative(configDir, resolve(skill.root, file)).replace(/\\/g, "/"),
  });

  const toFile = values.output !== undefined;
  const color = format === "text" && !toFile && !values["no-color"] && !process.env["NO_COLOR"] && process.stdout.isTTY === true;
  const body =
    format === "json" ? formatJson(report, ver)
    : format === "sarif" ? formatSarif(report, { version: ver, cwd, rules: RULES, config, docsBase: DOCS_BASE })
    : formatText(report, { color, quiet: values.quiet, showAllowed: values["show-allowed"] });

  if (toFile) {
    const file = resolve(values.output!);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
    const { error, warning, info } = report.counts;
    process.stderr.write(`skill-safety-lint: ${skills.length} skill(s), ${error} error(s), ${warning} warning(s), ${info} info. Report written to ${values.output}\n`);
  } else process.stdout.write(body);

  return shouldFail(report, failOn) ? 1 : 0;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (e) {
  if (e instanceof ToolError) process.stderr.write(`skill-safety-lint: ${e.message}\n`);
  else process.stderr.write(`skill-safety-lint: unexpected error\n${e instanceof Error ? e.stack ?? e.message : String(e)}\nPlease report this at https://github.com/ashugh12/skill-safety-lint/issues\n`);
  process.exitCode = 2;
}