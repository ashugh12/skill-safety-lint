import { describe, expect, it } from "vitest";
import { validateConfig } from "../src/config.js";
import { lintSkills, shouldFail } from "../src/engine.js";
import { loadSkill } from "../src/loader.js";
import { ToolError } from "../src/types.js";

describe("lintSkills", () => {
  it("flags a download piped into a shell", () => {
    const report = lintSkills([loadSkill("test/fixtures/remote-exec")]);
    expect(report.results[0]?.findings.map((f) => f.ruleId)).toContain("SL005");
    expect(shouldFail(report, "error")).toBe(true);
    expect(shouldFail(report, "never")).toBe(false);
  });

  it("accepts a skill with a name and a description", () => {
    const report = lintSkills([loadSkill("test/fixtures/clean")]);
    expect(report.results[0]?.findings).toEqual([]);
    expect(shouldFail(report, "error")).toBe(false);
  });
});

describe("validateConfig", () => {
  it("requires a reason on every allow entry", () => {
    expect(() => validateConfig({ allow: [{ rule: "SL005", file: "SKILL.md" }] })).toThrow(ToolError);
  });
});
