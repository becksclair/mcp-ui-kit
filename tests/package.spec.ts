import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";

test("the package ships the registry, notices and local agent guide", () => {
  const archive = test.info().outputPath("kit.tgz");

  execFileSync("bun", ["pm", "pack", "--ignore-scripts", "--filename", archive]);
  const files = execFileSync("tar", ["-tf", archive], { encoding: "utf8" }).split("\n");
  const skill = "skills/mcp-ui-kit";

  for (const file of [
    "llms.txt",
    "README.md",
    "LICENSE.liquid-glass",
    "THIRD-PARTY-NOTICES.txt",
    "src/public.ts",
    "registry/manifest.json",
    "registry/index.js",
    "registry/index.d.ts",
    "registry/styles.css",
    `${skill}/SKILL.md`,
    `${skill}/layout.md`,
    `${skill}/registry.md`,
  ])
    expect(files).toContain(`package/${file}`);

  expect(
    files.some((path) => /^package\/(tests|assets|scripts|\.registry-build)\//.test(path)),
  ).toBe(false);

  for (const root of [".agents", ".claude"])
    expect(realpathSync(`${root}/${skill}`)).toBe(realpathSync(skill));
});
