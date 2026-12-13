# Liquid Glass registry

Use named imports from `@heliasar/mcp-ui-kit`. The [manifest](../../registry/manifest.json) maps every live item at the pinned revision to its primary export. The [declarations](../../registry/index.d.ts) include the compound parts, prop types and controllers. No separate stylesheet import, CSS framework, alias or provider is required.

| Purpose         | Root exports                                                                                                                                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native actions  | `Button` takes React button props and a ref. It retains the kit's compact styling hooks.                                                                                                                              |
| Glass actions   | `GlassButton`, `GlassActionButton` for pending and success states, `GlassSlideToConfirm` for deliberate confirmation                                                                                                  |
| Toolbars        | `GlassButtonGroup` with `GlassButtonGroupItem`, `GlassButtonGroupText` and `GlassButtonGroupSeparator`                                                                                                                |
| Selection       | `GlassTabs`, `GlassSelect`, `Checkbox`, `Switch`, `RangeSlider`                                                                                                                                                       |
| Data entry      | `GlassInput`, `GlassInputError`, `GlassSearch`, `GlassDateReel`                                                                                                                                                       |
| Content         | `GlassBadge`, `GlassCard`, `GlassCounter`, `Icon`                                                                                                                                                                     |
| Disclosures     | `GlassAccordion` with `Item`, `Trigger`, `Content`, `List`, `Previous`, `Next` and `Close` parts                                                                                                                      |
| Menus           | `GlassDropdownMenu` or `GlassMenu` with `Trigger`, `Content`, `Item` and `Separator`. `GlassMenu` adds `Group`, `Label`, `Shortcut`, `CheckboxItem`, `RadioGroup`, `RadioItem`, `Sub`, `SubTrigger` and `SubContent`. |
| Overlays        | `GlassPopover` and `GlassDialog` with `Trigger`, `Content`, `Title`, `Description` and `Close`. Dialog also has `Icon` and `Footer`.                                                                                  |
| Notifications   | Mount `GlassToaster` once and call `toast`. Customize with `GlassToast`, `GlassToastTitle`, `GlassToastDescription`, `GlassToastAction` and `GlassToastClose`.                                                        |
| Motion          | `sweepPage`, `sweepFrom`, `warmSweep`, `pullPage`, `setGlassTempo`                                                                                                                                                    |
| Custom surfaces | `GlassLayer`, `GlassStyles`, `GlassLens`, `GlassReveal`, `GlassSwap`, `useGlassPopup`, `GlassPopupAnchor`, `GlassPopupSurface`, `GlassPopupText`                                                                      |

Compound parts use the complete name, e.g. `GlassDialogTitle`. Keep navigation between pages in links. `GlassTabs` is a keyboard-operated radio group for a single choice such as the active view. `GlassSelect` takes a visible label and can return `null`. Checkbox, switch and slider callbacks receive values directly.

```tsx
import {
  GlassTabs,
  GlassMenu,
  GlassMenuTrigger,
  GlassMenuContent,
  GlassMenuItem,
  RangeSlider,
} from "@heliasar/mcp-ui-kit";
import { useState } from "react";

export function Controls({ save }: { save: (rating: number) => void }) {
  const [view, setView] = useState("grid");
  const [rating, setRating] = useState(3);

  return (
    <>
      <GlassTabs
        aria-label="View"
        options={[
          { value: "grid", label: "Grid" },
          { value: "list", label: "List" },
        ]}
        value={view}
        onValueChange={setView}
      />
      <RangeSlider label="Rating" min={1} max={5} step={1} value={rating} onChange={setRating} />
      <GlassMenu>
        <GlassMenuTrigger>Actions</GlassMenuTrigger>
        <GlassMenuContent>
          <GlassMenuItem onSelect={() => save(rating)}>Save rating</GlassMenuItem>
        </GlassMenuContent>
      </GlassMenu>
    </>
  );
}
```

The pin has no dedicated rating or progress widget. Use a labeled slider for an editable score and a labeled native `<progress>` for read-only progress. Carousel is held back by the upstream registry at this revision.

## Popovers in short frames

Opt in with `scrollable`. The outer `className` still sets width and corner radius. Apply padding, gap, tint and scrollbar styles to `surfaceClassName`. That surface fills the rounded panel and moves with the glass. Without WebGL2 it sits over the frosted fallback.

```tsx
<GlassPopover>
  <GlassPopoverTrigger>Preferences</GlassPopoverTrigger>
  <GlassPopoverContent
    scrollable
    className="settings"
    surfaceClassName="settings-surface"
    over="edge"
    side="top"
    align="end"
  >
    <GlassPopoverTitle>Reading</GlassPopoverTitle>
    <GlassPopoverClose>Close</GlassPopoverClose>
    {fields}
    <GlassPopoverClose variant="solid">Save</GlassPopoverClose>
  </GlassPopoverContent>
</GlassPopover>
```

```css
.settings .settings-surface {
  background: #849eff33;
  padding: 19px 23px;
  scrollbar-width: none; /* optional */
}
@media (max-height: 360px) {
  .settings .settings-surface {
    gap: 7px;
    padding: 13px 17px;
  }
}
```

The panel shifts into view as needed and scrolls vertically only when its contents exceed the available height. `collisionPadding` reserves space at each edge (8px by default). Keep enough surface padding for the focus outline and its offset. The default is 1rem with 8px of scroll padding. Omit `scrollable` for the original visible overflow and outer padding.

## Host integration

- Set `data-theme="light"` or `data-theme="dark"` on the iframe's document element so menus and dialogs inherit the same theme. Supply an opaque page background. The native `Button` CSS variables apply to that component alone. For registry components, use their props and local CSS classes. Only the utilities needed by the registry are compiled.
- The clear material samples visible content within the widget document. Background images from HTTP URLs are skipped during sampling. Already loaded, canvas-readable images and local data or blob backgrounds can appear in the glass. The host owns images and search requests.
- Use `GlassToaster gather={false}` to keep the page still. Sweep affects the whole widget document. If `sweepPage({ ...sweepFrom(button), work, change })` returns false, await the work and apply the change yourself. Test the fallback path under reduced motion.
- Bundle every emitted JS and CSS file. UI SDK can split out an additional sheet-presentation chunk. For single-file delivery, disable code splitting and inline the built script and stylesheet. Include both license files listed in [Ship the widget](SKILL.md#ship-the-widget).
