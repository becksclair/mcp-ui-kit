# @heliasar/mcp-ui-kit

React 19 controls and a framework-free host bridge for browser widgets. The host owns actions and state. The native `Button` and all 21 live entries in the [pinned Liquid Glass registry](registry/manifest.json) are named exports from the package root; `@heliasar/mcp-ui-kit/bridge` exports the host bridge without pulling in React or the glass registry.

See the [component guide](skills/mcp-ui-kit/registry.md) for selection, menus, forms, overlays, notifications and motion, the [host bridge guide](skills/mcp-ui-kit/bridge.md) for host protocol wiring, and the [working example](tests/registry.tsx) for component composition.

## Install from Git

Choose a reviewed 40-character commit SHA. In a Bun project with React and React DOM 19, add the dependency to `package.json`, replacing `<sha>`, then run `bun install` and commit the lockfile.

```json
{
  "dependencies": {
    "@heliasar/mcp-ui-kit": "github:becksclair/mcp-ui-kit#<sha>"
  }
}
```

For a local trial, run `bun pm pack --ignore-scripts` in the kit directory and add the resulting tarball to the consumer with `bun add /path/to/kit.tgz`. Use a fresh tarball after edits.

Vite 8 and Bun bundle the shipped TSX, ESM and scoped CSS directly. No Tailwind setup or path aliases are needed. The registry uses the upstream UI SDK pair pinned to `0.1.0-beta.13`. See [Ship the widget](skills/mcp-ui-kit/SKILL.md#ship-the-widget) for the stylesheet and notices to distribute.

## AI agents

Start with the [local index](llms.txt) or read the [skill](skills/mcp-ui-kit/SKILL.md) and [layout and icon example](skills/mcp-ui-kit/layout.md) directly. Installing the dependency alone does not register a skill.

For project discovery, run this once from the consuming Git root after installing dependencies. Set `kit` to the actual project-relative install directory, for example `widget/node_modules/@heliasar/mcp-ui-kit` for a non-hoisted widget dependency.

```sh
kit=node_modules/@heliasar/mcp-ui-kit
for root in .agents .claude; do
  mkdir -p "$root/skills" && ln -s "../../$kit/skills/mcp-ui-kit" "$root/skills/"
done
```

Track `.agents/skills/mcp-ui-kit` (Codex) and `.claude/skills/mcp-ui-kit` (Claude Code). The command leaves existing entries intact and reports `File exists` on repeat. Inspect any conflict before choosing which skill to keep.

The links follow the installed revision. On a fresh checkout they dangle until dependencies are installed. After an install or upgrade, start a fresh session and look for `mcp-ui-kit`. If your checkout cannot preserve symlinks, point the agent at `skills/mcp-ui-kit/SKILL.md` inside the installed package.

## Use the button

```tsx
import { Button } from "@heliasar/mcp-ui-kit";
import { useState } from "react";

export function Toggle() {
  const [expanded, setExpanded] = useState(false);

  return (
    <Button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Show less" : "Show more"}
    </Button>
  );
}
```

The native button defaults to `type="button"` and accepts a ref. Tab to it and press Enter or Space. The label and expanded state change while focus stays on the button.

For a compact accent, pass `className="accent"`. See [Theming](skills/mcp-ui-kit/layout.md#theming) for adaptive defaults.

```css
button.accent {
  --mcp-button-bg: #1754bc;
  --mcp-button-fg: white;
  min-height: 2rem;
  padding: 0 1rem;
}
```

## Host bridge

Import `createHostBridge` from `@heliasar/mcp-ui-kit/bridge` to connect a widget to MCP Apps (`postMessage` JSON-RPC `2026-01-26`) and `window.openai` hosts without React, global import side effects, or the Liquid Glass registry.

Each connector replaces its ~150–190-line handwritten `widget/bridge.ts` (JSON-RPC, `window.openai`, T3 tool-prefix negotiation, Grok frame fitting, and height reporting) with a thin adapter that keeps only product types, result filtering and user-facing error copy:

```ts
import { createHostBridge, HostBridgeError } from "@heliasar/mcp-ui-kit/bridge";

const bridge = createHostBridge({
  appInfo: { name: "acme-mcp", version: "0.1.0" },
  timeoutMs: 20_000,
  sizing: { mode: "observe-element" },
  toolNamespace: { prefix: "acme.", tools: ["list_items", "inspect_item"] },
});

export const { connect, open } = bridge;

export async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  try {
    const result = await bridge.call(name, args);
    if (result.isError || !result.structuredContent) throw Error("Action unavailable.");

    return result.structuredContent as T;
  } catch (error) {
    if (error instanceof HostBridgeError) {
      if (error.code === "timeout") throw Error("Host timed out. Check status before retrying.");
      if (error.code === "unexpected_tool") throw Error("Tools unavailable. Request a fresh card.");

      throw Error("Action unavailable.");
    }
    throw error;
  }
}
```

See the [host bridge guide](skills/mcp-ui-kit/bridge.md) for the full before/after migration and option reference (`sizing`, `syncTheme`, `toolNamespace` including `initTimeoutMs`, `timeoutMs`, and returning `false` from `connect` to ignore partial payloads), and [bridge types](src/bridge.d.ts) for the TypeScript declarations.

## Run locally

Use Bun 1.4.5 and Node 24 or 26.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run playwright install --only-shell chromium
bun run verify
bun run check:consumer
bun run vite preview tests --outDir dist-ui
```

Open the printed address to try the toggle, disabled control and compact submit button. Submit returns focus to the toggle. Open `/registry.html` for the registry example.

## Upstream

Adapted under the [MIT license](LICENSE.liquid-glass) from Bilal Abdullah Gürşen’s [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass/tree/ce60ac1563d41a28db965233eeb793e6608b7774/src/components/liquid-glass) at `ce60ac1563d41a28db965233eeb793e6608b7774`.

- [Button](src/button.tsx) and [styles](src/button.css) adapt the medium tinted `GlassButton` in `glass-button.tsx` to native React events and a decorative first child.
- [Glass layer](src/glass.ts) uses the hover and press scales from `glass-layer.tsx` and the underdamped press spring from `engine.ts`.
- [Renderer](src/renderer.ts) and [fragment shader](src/shader.ts) specialize the shared WebGL2 canvas and tinted pill path in `engine.ts`. The bevel, reflection, inner shading, rim and caustic use the upstream design units. The tint fades to neutral at the rim. CSS supplies the shadow and the static face for reduced motion or unavailable WebGL2.
- The agent guide adapts the [pinned skill](https://github.com/bilalgursen/liquid-glass/blob/ce60ac1563d41a28db965233eeb793e6608b7774/skills/liquid-glass/SKILL.md) and [screen layout advice](https://liquidglass.onemorethink.dev/docs/layout). The upstream [agent instructions](https://liquidglass.onemorethink.dev/docs/ai) and [index](https://liquidglass.onemorethink.dev/llms.txt) cover the full component registry. Use the local guide for this package's API.

The native `Button` specializes the tinted material without DOM snapshots or image loads. Import `GlassButton` for the full upstream interaction and material options.

[Generated modules](registry/) preserve the registry’s React components, engine, accessibility behavior and compound APIs. [Regeneration](CONTRIBUTING.md#refresh-the-registry) applies local changes for static styles, image sampling, offline canvas controls and ESM declarations. See [third-party notices](THIRD-PARTY-NOTICES.txt) for UI SDK, Tailwind CSS and the motion effects.
