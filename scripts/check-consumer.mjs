// Exercise the archive or a GitHub commit outside the checkout so undeclared imports cannot resolve
// via the kit's development node_modules or Vite's project-root aliases.
import { mkdtemp, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";

const sha = process.argv[2];
if (sha !== undefined && !/^[a-f0-9]{40}$/.test(sha)) throw Error("Expected a full Git commit SHA");
const dependency = sha ? `github:becksclair/mcp-ui-kit#${sha}` : "file:./kit.tgz";
const dir = await mkdtemp(join(tmpdir(), "kit-consumer-"));
const { devDependencies: versions, name } = await Bun.file("package.json").json();
const packages = ["react", "react-dom", "@types/react", "@types/react-dom", "typescript", "vite"];

try {
  if (!sha) await $`bun pm pack --ignore-scripts --quiet --filename ${join(dir, "kit.tgz")}`;
  await Bun.write(
    join(dir, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: {
        [name]: dependency,
        ...Object.fromEntries(packages.map((key) => [key, versions[key]])),
      },
    }),
  );
  await copyFile("tests/registry.tsx", join(dir, "registry.tsx"));
  await copyFile("tests/registry.html", join(dir, "index.html"));
  await copyFile("tests/bridge.ts", join(dir, "bridge.ts"));
  const run = $.cwd(dir);

  await run`bun install --ignore-scripts`;
  if (sha && !(await Bun.file(join(dir, "bun.lock")).text()).includes(sha)) {
    throw Error("Bun did not lock the requested commit");
  }
  await run`bun run tsc --strict --noUncheckedIndexedAccess --noEmit --target es2022 --jsx react-jsx --module NodeNext registry.tsx bridge.ts`;
  await run`bun run tsc --strict --noUncheckedIndexedAccess --noEmit --target es2022 --jsx react-jsx --module ESNext --moduleResolution bundler registry.tsx bridge.ts`;
  await run`node -e 'import { createHostBridge, HostBridgeError } from "@heliasar/mcp-ui-kit/bridge"; const b = createHostBridge({ appInfo: { name: "x", version: "1" }, timeoutMs: 1000, sizing: { mode: "css-variable" } }); if (typeof b.connect !== "function" || !(new HostBridgeError("timeout", "t") instanceof Error)) process.exit(1);'`;
  const { components } = await Bun.file(
    join(dir, "node_modules", name, "registry/manifest.json"),
  ).json();
  const names = ["Button", ...Object.values(components)];
  if (names.length !== 22) throw Error("Unexpected registry count");
  for (const notice of ["LICENSE.liquid-glass", "THIRD-PARTY-NOTICES.txt"]) {
    if (!(await Bun.file(join(dir, "node_modules", name, notice)).exists())) throw Error(notice);
  }

  const exported =
    await run`bun -e 'import * as kit from "@heliasar/mcp-ui-kit"; console.log(JSON.stringify(Object.keys(kit).filter(key => typeof kit[key] === "function")))' `.json();
  for (const key of names) {
    if (!exported.includes(key)) throw Error("Missing export " + key);
  }
  await run`bun run vite build --base ./`;
  const html = await Bun.file(join(dir, "dist/index.html")).text();

  if (!html.includes('rel="stylesheet"')) throw Error("The registry CSS was pruned");

  await run`bun build bridge.ts --target browser --minify --outdir dist-bridge`;
  const bridgeOut = await Bun.file(join(dir, "dist-bridge/bridge.js")).text();

  if (Buffer.byteLength(bridgeOut, "utf8") >= 12_288)
    throw Error("Bridge bundle unexpectedly large: " + Buffer.byteLength(bridgeOut, "utf8"));
  if (/react-dom|data-glass|@ui-sdk|LiquidGlass/.test(bridgeOut))
    throw Error("Bridge bundle pulled in React or glass registry");
  console.log(
    "Verified native Button,",
    names.length - 1,
    "registry entries, and bridge (" + Buffer.byteLength(bridgeOut, "utf8") + " B) from",
    dependency,
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
