# Layout and icons

Keep the content easy to scan. Use plain panels for results, align labels and values on opposite edges and reserve glass for actions. Give the primary action a visible verb. Allow the row to wrap in a narrow widget before labels or focus rings get clipped.

Match control heights within a row. Start with the button's `2.5rem` minimum (40px at a 16px root). For a denser row, adjust minimum height and padding together through a shared class. Use the project's spacing scale, leaving at least 8px between buttons and more between groups.

## Theming

Follow the system theme or set `data-theme="light"` or `data-theme="dark"` on an ancestor to match the host. Native `Button` defaults use `--color-background-secondary`, `--color-text-primary` and `--color-border-focus` when supplied. For an accent, set `--mcp-button-bg` and `--mcp-button-fg` together on the button.

## Choose a symbol

- Keep words for options, unfamiliar actions and the main decision. A familiar repeated action like zooming in can use an icon alone. Give the button an `aria-label` naming the action and hide the decorative SVG from assistive technology.
- Reuse the connector's local SVG set first. If it needs a set, upstream examples use Hugeicons (`@hugeicons/react` with `@hugeicons/core-free-icons`). The kit also exports a small [Icon set](../../registry/controls/Icon.d.ts). Render the SVG as a child and set its dimensions explicitly.

## Example

```tsx
import { Button } from "@heliasar/mcp-ui-kit";

export function Zoom({ zoomIn, reset }: { zoomIn: () => void; reset: () => void }) {
  return (
    <div role="group" aria-label="Zoom" className="zoom">
      <Button className="zoomIn" aria-label="Zoom in" onClick={zoomIn}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
          <path d="M3 9h12M9 3v12" stroke="currentColor" strokeWidth="2" />
        </svg>
      </Button>
      <Button onClick={reset}>Reset zoom</Button>
    </div>
  );
}
```

```css
.zoom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

button.zoomIn {
  min-width: 2.5rem;
  padding: 0;
}
```
