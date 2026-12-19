import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

test("the package ships the registry, bridge, notices and local agent guide", () => {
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
    "src/bridge.js",
    "src/bridge.d.ts",
    "registry/manifest.json",
    "registry/index.js",
    "registry/index.d.ts",
    "registry/styles.css",
    `${skill}/SKILL.md`,
    `${skill}/bridge.md`,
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

test("the bridge subpath builds small without React or the glass registry", () => {
  const html = readFileSync("tests/dist-ui/bridge.html", "utf8");
  const script = html.match(/src="([^"]+\.js)"/)?.[1];

  expect(script).toBeTruthy();
  expect(html).not.toContain('rel="stylesheet"');

  const bundle = readFileSync(join("tests/dist-ui", script!), "utf8");

  expect(Buffer.byteLength(bundle, "utf8")).toBeLessThan(12_288);
  expect(bundle).not.toMatch(/react-dom|data-glass|@ui-sdk|LiquidGlass/);
});
