import { relative, resolve } from "node:path";
import { lintSkills } from "./engine.js";
import { loadSkills } from "./loader.js";
import { DEFAULT_CONFIG, type Config, type Report, type Skill } from "./types.js";

export * from "./core.js";
export { loadSkill, loadSkills, discoverSkills } from "./loader.js";
export { validateConfig, loadConfigFile, findConfig, CONFIG_FILE } from "./config.js";
export { formatSarif, type SarifOptions } from "./reporters/sarif.js";

export interface LintPathOptions {
  config?: Config;
  /** Folder that `allow[].file` paths are relative to. Defaults to the current directory. */
  configDir?: string;
  configPath?: string | null;
}

/** Scan one skill folder or a folder of skills. */
export function lintPath(target: string | string[], options: LintPathOptions = {}): Report {
  const targets = Array.isArray(target) ? target : [target];
  const skills: Skill[] = targets.flatMap(loadSkills);
  const configDir = resolve(options.configDir ?? process.cwd());
  return lintSkills(skills, {
    config: options.config ?? DEFAULT_CONFIG,
    configPath: options.configPath ?? null,
    allowPath: (skill, file) => relative(configDir, resolve(skill.root, file)).replace(/\\/g, "/"),
  });
}