# Host bridge

Import the framework-free host bridge from `@heliasar/mcp-ui-kit/bridge`. It has no React dependency, performs no global DOM side effects at import or factory time, and does not pull in the Liquid Glass registry or styles.

```ts
import {
  createHostBridge,
  HostBridgeError,
  type BridgeToolResult,
} from "@heliasar/mcp-ui-kit/bridge";
```

## Create a connector adapter

Call `createHostBridge(options)` once in your widget's thin adapter module. Keep product types, result filtering and user-facing error copy in that adapter.

```ts
const bridge = createHostBridge({
  appInfo: { name: "acme-mcp", version: "0.1.0" },
  timeoutMs: 20_000,
  sizing: { mode: "observe-element" },
  toolNamespace: {
    prefix: "acme.",
    tools: ["list_items", "inspect_item"],
  },
  syncTheme: false,
});
```

### Options

| Option            | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `appInfo`         | `{ name, version }` sent in JSON-RPC `ui/initialize` with `protocolVersion: "2026-01-26"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `timeoutMs`       | Timeout in milliseconds for JSON-RPC requests (`ui/initialize`, `tools/call`, `ui/open-link`, `ui/message`, `ui/request-display-mode`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `sizing`          | Height reporting mode: `{ mode: "css-variable", property?: "--preferred-height" }` (reads a root CSS custom property, deduplicates repeats, uses `window.openai.notifyIntrinsicHeight` or `ui/notifications/size-changed`) or `{ mode: "observe-element", target?: "root" }` (observes an element with `ResizeObserver`, `load`, `document.fonts.ready`, and `openai:set_globals`, reporting `Math.ceil(target.getBoundingClientRect().height)` to `window.openai.notifyIntrinsicHeight` when available and `ui/notifications/size-changed` after `ui/initialize`). When using Liquid Glass buttons near the bottom of an inline card, set `overflow: clip` on `#root` (keeping `html, body { overflow-x: clip; }`) so the ~17px glass canvas halo cannot inflate `documentElement.scrollHeight` past `#root`'s reported height and spawn a vertical scrollbar. |
| `toolNamespace`   | Optional `{ prefix, tools, timeoutMs?: 20000, initTimeoutMs?: 2000 }` for hosts that deliver namespaced tool names in `hostContext.toolInfo.tool.name` (immediately or via `ui/notifications/host-context-changed`). Accepts unprefixed or prefixed names from `tools`, fails calls with `HostBridgeError("unexpected_tool")` on an unexpected name, bounds how long early calls wait for `ui/initialize` to `initTimeoutMs` (capped at the request `timeoutMs`) before falling back to unprefixed calls, and falls back to unprefixed calls after `timeoutMs` if no tool name arrives.                                                                                                                                                                                                                                                                         |
| `syncTheme`       | Opt-in (`false` by default). When `true`, syncs `light` or `dark` from `window.openai.theme`, `openai:set_globals`, `ui/initialize` and `ui/notifications/host-context-changed` onto `document.documentElement.dataset.theme`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `onHostContext`   | Optional `(context: BridgeHostContext, delta?: BridgeHostContext) => void`. Receives cumulative merged host context (`theme`, `displayMode`, `availableDisplayModes`, `safeAreaInsets`, `styles`, and merged `raw` payload) plus the incoming `delta` from `ui/initialize`, `ui/notifications/host-context-changed`, and `window.openai` initial/updated globals (`theme`, `displayMode`, `safeArea`, `styles`). Partial updates preserve omitted fields; switching `theme` or explicitly clearing `styles` resets stale `styles`; same-theme `styles.variables` updates replace prior variables. OpenAI `safeArea.insets` is normalized to `safeAreaInsets`.                                                                                                                                                                                                   |
| `onToolInput`     | Optional `(input: unknown) => void`. Receives `window.openai.toolInput`, `openai:set_globals` `toolInput`, and `ui/notifications/tool-input` (`params.arguments ?? params`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `onToolCancelled` | Optional `(reason?: string) => void`. Receives `ui/notifications/tool-cancelled` `params.reason` when it is a string.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### Methods

- `connect(onToolResult)` — starts host listeners (`window.openai.toolOutput`, `window.openai.toolResponseMetadata`, `openai:set_globals`, and JSON-RPC messages strictly from `window.parent`), applies frame fitting for embedded hosts (`data-embedded`, inline frame fix on `https://mcp-sandbox.grokusercontent.com`, and `data-fit-frame` for `grok-bot` and `t3-code`), runs `ui/initialize` → `ui/notifications/initialized`, and returns a teardown function. `onToolResult(data, meta?)` receives an optional metadata object: MCP Apps `ui/notifications/tool-result` forwards a record `params._meta`, and `window.openai` forwards a record `toolResponseMetadata`; each also delivers when only metadata is present: `(undefined, meta)`. Existing one-argument callbacks remain valid. Return `false` from `onToolResult` to ignore a partial payload so an initialization failure still delivers `null` (returning `undefined` counts the payload as accepted).
- `call(name, args?)` — invokes `window.openai.callTool` or JSON-RPC `tools/call` and returns the raw `BridgeToolResult` (`structuredContent`, `isError`, `_meta`, `meta`). Rejects with `HostBridgeError` (`code`: `"timeout" | "unexpected_tool" | "rpc_error" | "no_host"`).
- `open(href)` — opens an external URL via `window.openai.openExternal` or JSON-RPC `ui/open-link`.
- `notifyHeight()` — triggers a height check/notification manually (for example inside a `useEffect` when a card switches between compact and expanded `--preferred-height` layouts).
- `sendMessage(text)` — sends a user message via `window.openai.sendFollowUpMessage({ prompt: text })` or JSON-RPC `ui/message` with `{ role: "user", content: [{ type: "text", text }] }`. Rejects with `HostBridgeError("rpc_error")` if the host answers `{ isError: true }` and `HostBridgeError("no_host")` when no host is connected.
- `requestDisplayMode(mode)` — requests `"inline" | "fullscreen" | "pip"` via `window.openai.requestDisplayMode({ mode })` or JSON-RPC `ui/request-display-mode` and resolves to `{ mode }` when the host returns a valid display mode, or `{}` otherwise. Rejects with `HostBridgeError("no_host")` when no host is connected.

## Connector before and after

Before (connector carries ~150–190 lines of JSON-RPC, `window.openai`, T3 prefix, Grok frame, and sizing boilerplate):

```ts
// widget/bridge.ts — handwritten host protocol + product logic mixed together
const waiting = new Map<number, (value: unknown) => void>();
function rpc(method: string, params: Record<string, unknown>) {
  /* postMessage + timeout */
}
function fitGrokFrame() {
  /* inline iframe fix */
}
function t3Prefix(host?: HostContext) {
  /* late toolInfo + 20s fallback */
}
export function connect(onData: (data: unknown) => void) {
  /* globals, message source check, initialize, ResizeObserver */
}
export async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  /* ... */
}
export function open(href: string) {
  /* openExternal or ui/open-link */
}
```

After (thin product adapter over `@heliasar/mcp-ui-kit/bridge`):

```ts
// widget/bridge.ts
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
