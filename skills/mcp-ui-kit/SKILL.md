---
name: mcp-ui-kit
description: Use when building or reviewing React widgets with @heliasar/mcp-ui-kit, including button actions, screen layout, icons, theming and bundling.
---

# MCP UI Kit

## Wire the action

Use the installed React 19 package. Its only export is `import { Button } from "@heliasar/mcp-ui-kit"`. It takes native button props (including `ref`) and children, defaults to `type="button"` and excludes `dangerouslySetInnerHTML`. Keep navigation in links and choices in the project's selection controls.

Keep tool calls, domain state and error handling in the connector. Wire `onClick` to the real action, use `disabled` while it cannot run and derive feedback from its result. For a form submission, set `type="submit"` and handle the form's submit event.

For a screen, action row, theme or icon, follow [Layout and icons](layout.md). Style through `className` and the kit's CSS variables. The upstream Liquid Glass registry uses shadcn, Tailwind and an `@/` alias. This package needs none of those and exposes neither `Glass*` components nor `icon`, `size` or `material` props. The tint comes from CSS without sampling the page.

## Check the widget

- Tab through the controls. Verify visible focus, accessible names, Enter and Space activation, and that disabled actions stay inert.
- Check contrast in light and dark themes. With reduced motion or WebGL2 unavailable, the built-in static CSS face should remain readable and interactive.

## Ship the widget

Bundle the TSX, imported scoped CSS and icons locally. Check that neither delivery mode requests third-party assets.

- **Self-contained HTML.** Inline the script, styles and icons so the widget renders without fetching assets.
- **Connector-served files.** The host resolves `/assets/…` against its own origin. Give scripts and styles absolute URLs that include the connector's trusted public origin and mount path. List that origin in the widget CSP's resource domains. Render the HTML from `resources/read` on a different origin and confirm the scripts and styles load from the connector.

Copy `LICENSE.liquid-glass` from the installed `@heliasar/mcp-ui-kit` directory into the distributed output after building. Verify the notice reaches the final archive or image alongside the assets.
