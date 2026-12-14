import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { RULES } from "./rules/index.js";
import { DEFAULT_CONFIG, SEVERITY_ORDER, ToolError, type AllowEntry, type Config, type RuleSetting } from "./types.js";

export const CONFIG_FILE = ".skilllintrc.json";
const MIN_REASON = 10;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Strict on purpose: a typo in a security config should fail loudly. */
export function validateConfig(raw: unknown, source = CONFIG_FILE): Config {
  const bad = (msg: string): never => { throw new ToolError(`${source}: ${msg}`); };
  if (!isObject(raw)) return bad("must be a JSON object");

  const known = new Set(["$schema", "failOn", "rules", "allow"]);
  for (const key of Object.keys(raw)) if (!known.has(key)) bad(`unknown key "${key}" (allowed: failOn, rules, allow)`);

  const ruleIds = new Set(RULES.map((r) => r.id));
  const config: Config = { failOn: DEFAULT_CONFIG.failOn, rules: {}, allow: [] };

  if (raw["failOn"] !== undefined) {
    const v = raw["failOn"];
    if (v !== "never" && !SEVERITY_ORDER.includes(v as never)) bad(`"failOn" must be one of error, warning, info, never`);
    config.failOn = v as Config["failOn"];
  }

  if (raw["rules"] !== undefined) {
    const rules = raw["rules"];
    if (!isObject(rules)) return bad(`"rules" must be an object such as { "SL009": "off" }`);
    for (const [id, setting] of Object.entries(rules)) {
      if (!ruleIds.has(id)) bad(`unknown rule "${id}" in "rules" (run \`skill-safety-lint rules\` to list them)`);
      if (setting !== "off" && !SEVERITY_ORDER.includes(setting as never)) bad(`rule ${id} must be "off", "error", "warning" or "info"`);
      config.rules[id] = setting as RuleSetting;
    }
  }

  if (raw["allow"] !== undefined) {
    const allow = raw["allow"];
    if (!Array.isArray(allow)) return bad(`"allow" must be a list`);
    allow.forEach((entry: unknown, i) => {
      const at = `allow[${i}]`;
      if (!isObject(entry)) return bad(`${at} must be an object with rule, file and reason`);
      for (const key of Object.keys(entry)) if (!["rule", "file", "line", "reason"].includes(key)) bad(`${at} has unknown key "${key}"`);
      const { rule, file, line, reason } = entry;
      if (typeof rule !== "string" || !ruleIds.has(rule)) bad(`${at}.rule must be a rule id such as "SL006"`);
      if (typeof file !== "string" || file.trim() === "") bad(`${at}.file must be a path or glob, relative to this config file`);
      if (line !== undefined && (!Number.isInteger(line) || (line as number) < 1)) bad(`${at}.line must be a positive whole number`);
      if (typeof reason !== "string" || reason.trim().length < MIN_REASON) {
        bad(`${at}.reason is required and must explain the decision (at least ${MIN_REASON} characters), so reviewers can see why this finding is accepted`);
      }
      const item: AllowEntry = { rule: rule as string, file: (file as string).replace(/\\/g, "/").replace(/^\.\//, ""), reason: (reason as string).trim() };
      if (line !== undefined) item.line = line as number;
      config.allow.push(item);
    });
  }
  return config;
}

export function loadConfigFile(path: string): Config {
  let text: string;
  try { text = readFileSync(path, "utf8"); }
  catch { throw new ToolError(`Cannot read config file ${path}`); }
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^﻿/, "")); }
  catch (e) { throw new ToolError(`${path}: not valid JSON (${e instanceof Error ? e.message : String(e)})`); }
  return validateConfig(raw, path);
}

/** Walk up from `startDir` until a config is found or the repository root is passed. */
export function findConfig(startDir: string): string | null {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, CONFIG_FILE);
    if (existsSync(candidate)) return candidate;
    if (existsSync(join(dir, ".git"))) return null; // do not leave the repository
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}