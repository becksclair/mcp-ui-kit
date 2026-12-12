# @heliasar/mcp-ui-kit

A React 19 button for browser widgets. The host owns the action and its state.

## Install from Git

Choose a reviewed 40-character commit SHA. In a Bun project with React 19, add the dependency to `package.json`, replacing `<sha>`, then run `bun install` and commit the lockfile.

```json
{
  "dependencies": {
    "@heliasar/mcp-ui-kit": "github:becksclair/mcp-ui-kit#<sha>"
  }
}
```

Vite 8 and Bun bundle the shipped TSX and scoped CSS directly. Keep the emitted stylesheet with your widget. The package needs no build hook, alias, Tailwind configuration or runtime requests.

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

Set `data-theme="light"` or `data-theme="dark"` on an ancestor to override the system theme. Defaults use `--color-background-secondary`, `--color-text-primary` and `--color-border-focus` when supplied. For a compact accent, pass a class through `className` as in the [example](tests/index.html).

```css
button.accent {
  --mcp-button-bg: #1754bc;
  --mcp-button-fg: white;
  min-height: 2rem;
  padding: 0 1rem;
}
```

## Run locally

Use Bun 1.4.5 and Node 24 or 26.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run playwright install --only-shell chromium
bun run verify
bun run vite preview tests --outDir dist-ui
```

Open the printed address to try the toggle, disabled control and compact submit button. Submit returns focus to the toggle.

## Upstream

Adapted under the [MIT license](LICENSE.liquid-glass) from Bilal Abdullah Gürşen’s [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass/tree/ce60ac1563d41a28db965233eeb793e6608b7774/src/components/liquid-glass) at `ce60ac1563d41a28db965233eeb793e6608b7774`.

- [Button](src/button.tsx) and [styles](src/button.css) adapt the medium tinted `GlassButton` in `glass-button.tsx` to native React events and a decorative first child.
- [Glass layer](src/glass.ts) uses the hover and press scales from `glass-layer.tsx` and the underdamped press spring from `engine.ts`.
- [Renderer](src/renderer.ts) and [fragment shader](src/shader.ts) specialize the shared WebGL2 canvas and tinted pill path in `engine.ts`. The bevel, reflection, inner shading, rim and caustic use the upstream design units. The tint fades to neutral at the rim. CSS supplies the shadow and the static face for reduced motion or unavailable WebGL2.

The tinted material needs no DOM snapshots or image loads. Dragging, merging and animated label replacement are omitted.
