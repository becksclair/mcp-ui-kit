import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";

test("the package ships the same agent guide used in this repo", () => {
  const archive = test.info().outputPath("kit.tgz");

  execFileSync("bun", ["pm", "pack", "--ignore-scripts", "--filename", archive]);
  const files = execFileSync("tar", ["-tf", archive], { encoding: "utf8" }).split("\n");
  const skill = "skills/mcp-ui-kit";

  for (const file of [
    "llms.txt",
    "README.md",
    "LICENSE.liquid-glass",
    `${skill}/SKILL.md`,
    `${skill}/layout.md`,
  ])
    expect(files).toContain(`package/${file}`);

  for (const root of [".agents", ".claude"])
    expect(realpathSync(`${root}/${skill}`)).toBe(realpathSync(skill));
});
