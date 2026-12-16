---
name: mcp-ui-kit
description: Use when building or reviewing browser widgets with @heliasar/mcp-ui-kit, including Liquid Glass controls, the framework-free host bridge, screen layout, icons, theming and bundling.
---

# MCP UI Kit

## Connect to the host

Use `createHostBridge` from `@heliasar/mcp-ui-kit/bridge` instead of copying JSON-RPC, `window.openai`, T3 prefix, Grok frame, or frame-sizing code into each widget. The bridge subpath is framework-free, has no side effects at import, and does not pull in the Liquid Glass registry. See the [host bridge guide](bridge.md) for sizing modes, opt-in theme syncing, error mapping and a connector adapter example.

## Wire the action

For a native action use `import { Button } from "@heliasar/mcp-ui-kit"`. It takes native button props (including `ref`) and children, defaults to `type="button"` and excludes `dangerouslySetInnerHTML`. Keep navigation in links. See the [registry guide](registry.md) for choices, menus, inputs, dialogs and the full upstream `GlassButton`.

Keep tool calls, domain state and error handling in the connector. Wire `onClick` to the real action, use `disabled` while it cannot run and derive feedback from its result. For a form submission, set `type="submit"` and handle the form's submit event.

For a screen, action row, theme or icon, follow [Layout and icons](layout.md). Style the native `Button` through `className` and its CSS variables. Registry controls include scoped utility styles and use their own props. Set the theme on the document element for portalled content.

## Check the widget

- Tab through the controls. Verify visible focus, accessible names, Enter and Space activation, and that disabled actions stay inert.
- Check contrast in light and dark themes. With reduced motion or WebGL2 unavailable, the native button’s static CSS face should remain readable and interactive.

## Ship the widget

Bundle the TSX, ESM chunks, imported scoped CSS and icons locally. Check that neither delivery mode requests third-party assets.

- **Self-contained HTML.** Inline the script, styles and icons so the widget renders without fetching assets.
- **Connector-served files.** The host resolves `/assets/…` against its own origin. Give scripts and styles absolute URLs that include the connector's trusted public origin and mount path. List that origin in the widget CSP's resource domains. Render the HTML from `resources/read` on a different origin and confirm the scripts and styles load from the connector.

Copy `LICENSE.liquid-glass` and `THIRD-PARTY-NOTICES.txt` from the installed `@heliasar/mcp-ui-kit` directory into the distributed output after building. Verify both notices reach the final archive or image alongside the assets.
