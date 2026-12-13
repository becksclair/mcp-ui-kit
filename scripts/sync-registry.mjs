// Run with the extracted upstream archive. No network or install hooks in the package.
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { $ } from "bun";

const revision = "ce60ac1563d41a28db965233eeb793e6608b7774";
const root = resolve(process.argv[2] ?? ".");
const folder = "src/components/liquid-glass/";
const hash = createHash("sha256");
const files = [...new Bun.Glob(folder + "**/*.ts*").scanSync({ cwd: root })].sort();

for (const path of ["LICENSE", "src/docs/content.ts", ...files]) {
  hash.update(path).update(await Bun.file(resolve(root, path)).bytes());
}
if (hash.digest("hex") !== "5728585a313d63ad99453f7ef8360f2430d5552bbf5dbcea86a37e3458fdf46b") {
  throw new Error("Provide the Liquid Glass source directory at " + revision);
}

// Use the actual registry, including its release filters. The upstream index alone
// omits compound controls, while the folder includes unreleased components.
const {
  REGISTRY: [all, ...items],
} = await import(resolve(root, "src/docs/content.ts"));

await $`mkdir -p .registry-build`;
const build = await mkdtemp(".registry-build/sync-");
const source = build + "/source";
const out = build + "/out";

await $`mkdir -p ${source} ${out}`;
const entries = all.entries.map((path) => path.slice(folder.length).replace(/\.tsx?$/, ""));
const barrel = entries
  .filter((name) => name !== "index")
  .map((name) => "export * from './" + name + ".js'");

barrel.push(
  "export * from './upstream.js'",
  "export { Icon, type IconName, type IconProps } from './controls/Icon.js'",
);
await Bun.write(source + "/index.ts", barrel.join("\n") + "\n");

for (const path of files) {
  const name = path.slice(folder.length);
  // The pin holds Carousel out of REGISTRY. Exclude its utility candidates too.
  if (name === "glass-carousel.tsx" && !entries.includes("glass-carousel")) continue;
  let code = await Bun.file(resolve(root, path)).text();

  code = code.replace(/(from\s+|import\()'(\.[^']+)'/g, "$1'$2.js'");

  if (name.endsWith(".tsx")) {
    // Includes cloned triggers and props passed through UI SDK to a portal.
    code = code
      .replace(/^(?!\s*(?:\/\/|\*)).*$/gm, (line) =>
        line
          .replace(/\bclassName=/g, 'data-mcp-glass="" className=')
          .replace(/\bclassName: (?=['`])/g, "'data-mcp-glass': '', className: "),
      )
      .replaceAll("t-reel", "mcp-t-reel");
  }

  if (name === "dom-snapshot.ts") {
    // Reuse already decoded, readable page images. Only make copies of local
    // data/blob backgrounds. Never re-request a host image with CORS.
    code = code
      .replace(/const isSameOrigin =[\s\S]*?const copies =/, "const copies =")
      .replace("    if (!isSameOrigin(src)) image.crossOrigin = 'anonymous'\n", "")
      .replace(
        "source = imageCopy(image.src)",
        "if (!/^(data:|blob:)/i.test(image.src)) continue\n      source = imageCopy(image.src)",
      )
      .replace(
        /\/\/ The element itself[^\n]*\n +const image = .*imageCopy\(src\)/,
        "const image = element",
      );
  }
  if (name === "glass-popover.tsx") {
    // Keep the list that GlassPopup animates as the single scrolling and tint surface.
    code = code
      .replace(
        "export type GlassPopoverContentProps = {",
        `$&
  /** Fit the panel to the viewport and scroll its contents when necessary. */
  scrollable?: boolean
  /** Styles the inner surface, including padding, tint and scrollbars. */
  surfaceClassName?: string`,
      )
      .replace(
        "over = 'center', side",
        "scrollable, surfaceClassName = '', style, over = 'center', side",
      )
      .replace(
        'data-glass-popup=""',
        `$&
      data-mcp-scrollable={scrollable ? (sideOffset === undefined ? over : 'offset') : undefined}
      style={scrollable ? state => ({
        ...(typeof style === 'function' ? style(state) : style),
        '--mcp-panel-height': 'calc(100dvh - ' + 2 * (rest.collisionPadding ?? 8) + 'px)',
      }) : style}`,
      )
      .replace("sideOffset === undefined ? OVER", "!scrollable && sideOffset === undefined ? OVER")
      // The SDK prevents scrolling on initial focus and when wrapping Tab.
      .replace(
        'data-glass-list=""',
        `$&
          onFocusCapture={scrollable ? ({ currentTarget, target }) => {
            if (!currentTarget.contains(target) || currentTarget.scrollHeight <= currentTarget.clientHeight) return
            const options = { block: 'nearest', inline: 'nearest', container: 'nearest' } as const
            target.scrollIntoView(options)
          } : undefined}`,
      )
      .replace(
        'className="flex flex-col gap-3"',
        "className={`flex flex-col gap-3 ${surfaceClassName}`}",
      );
  }
  if (name === "glass-dialog.tsx") {
    // Don't shadow the SDK imports used in public prop types during declaration emit.
    code = code
      .replace(/: Dialog(Title|Description) } = useContext/g, ": Part$1 } = useContext")
      .replace(/<Dialog(Title|Description) data-mcp/g, "<Part$1 data-mcp");
  }
  if (name === "engine.ts")
    code = code.replace(
      "const glCanvas =",
      "if (typeof WebGL2RenderingContext === 'undefined') return null\n  const glCanvas =",
    );
  if (name === "controls/glass/useGlassCanvas.ts") {
    code = code
      .replace(
        "import type { GlassViewHandle",
        "import { getGlassRuntime } from './runtime.js'\nimport type { GlassViewHandle",
      )
      .replace(
        /    \/\/ The renderer loads lazily[\s\S]*?\.then\(\(runtime\) => runtime.createView/,
        "    if (typeof WebGL2RenderingContext === 'undefined') return\n    getGlassRuntime().then(runtime => runtime.createView",
      )
      .replace(
        ".catch((error) => console.warn('Liquid glass renderer unavailable', error))",
        ".catch(() => canvas.removeAttribute('data-painted'))",
      );
  }
  if (name === "controls/glass/runtime.ts") {
    code = code.replace(
      "v.renders++",
      "if (v.renders === 0) v.canvas.dataset.painted = ''\n    v.renders++",
    );
  }
  if (name === "controls/Checkbox.tsx")
    code = code.replace("<CheckboxControl\n", '<CheckboxControl data-mcp-control="checkbox"\n');
  if (name === "controls/Switch.tsx")
    code = code.replace("<SwitchControl\n", '<SwitchControl data-mcp-control="switch"\n');
  if (name === "controls/RangeSlider.tsx")
    code = code.replace(
      "style={{ height: areaH }}",
      "data-mcp-slider=\"\" style={{ height: areaH, '--mcp-value': fraction * 100 + '%' } as React.CSSProperties}",
    );

  await Bun.write(source + "/" + (name === "index.ts" ? "upstream.ts" : name), code);
}

await $`bun run tsc --ignoreConfig --strict --module NodeNext --target ES2022 --types react,react-dom --jsx react-jsx --declaration --outDir ${out} ${source}/index.ts`;
await Bun.write(build + "/input.css", Bun.file("scripts/registry.css"));
await $`bun run tailwindcss -i ${build}/input.css -o ${build}/utilities.css`;

// Theme values are inlined. Scope each emitted class (including group and
// pseudo selectors) and namespace custom properties without adding specificity.
const css = (await Bun.file(build + "/utilities.css").text())
  .replaceAll("--tw-", "--mcp-tw-")
  .replace(
    "*, ::before, ::after, ::backdrop",
    "[data-mcp-glass], [data-mcp-glass]::before, [data-mcp-glass]::after",
  )
  .replace(/^(?!\s*@).* \{$/gm, (line) =>
    line.replace(/(?<!\\)\.(?!\d)/g, ":where([data-mcp-glass])."),
  );
const base = await Bun.file("scripts/base.css").text();

await Bun.write(out + "/styles.css", base + "\n" + css);
// Attach CSS to leaf modules so a tree-shaken barrel cannot drop their styles.
for (const name of new Bun.Glob("**/*.{js,d.ts}").scanSync({ cwd: out })) {
  const file = Bun.file(out + "/" + name);
  const cssPath = name.startsWith("controls/") ? "../styles.css" : "./styles.css";
  const code = await file.text();
  const header = code.includes("react/jsx-runtime") ? "import '" + cssPath + "';\n" : "";

  await Bun.write(file, code.replace(/^'use client';\n/, header).replace(/[ \t]+$/gm, ""));
}
await Bun.write(
  out + "/manifest.json",
  JSON.stringify(
    { revision, components: Object.fromEntries(items.map(({ name, title }) => [name, title])) },
    null,
    2,
  ) + "\n",
);
await $`mkdir -p registry && cp -R ${out}/. registry/`;
await rm(build, { recursive: true });
