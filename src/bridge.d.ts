export type BridgeTheme = "light" | "dark";

export type BridgeDisplayMode = "inline" | "fullscreen" | "pip";

export type BridgeSafeAreaInsets = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
};

export type BridgeHostContext = {
  theme?: BridgeTheme;
  displayMode?: BridgeDisplayMode;
  availableDisplayModes?: BridgeDisplayMode[];
  safeAreaInsets?: BridgeSafeAreaInsets;
  styles?: { variables?: Record<string, string>; css?: { fonts?: string } };
  raw?: Record<string, unknown>;
};

export type HostBridgeErrorCode = "timeout" | "unexpected_tool" | "rpc_error" | "no_host";

export declare class HostBridgeError extends Error {
  readonly code: HostBridgeErrorCode;
  constructor(code: HostBridgeErrorCode, message: string);
}

export interface BridgeAppInfo {
  name: string;
  version: string;
}

export interface BridgeToolNamespace {
  /** Optional prefix expected when the host namespaces tools, e.g. `"myapp."`. */
  prefix: string;
  /** Unprefixed tool names accepted from `hostContext.toolInfo.tool.name`. */
  tools: readonly string[];
  /** Milliseconds to wait for late `toolInfo` before falling back to unprefixed calls. Defaults to 20000. */
  timeoutMs?: number;
  /** Milliseconds an early tool call waits for `ui/initialize` before falling back to an unprefixed call. Defaults to 2000 (capped at `HostBridgeOptions.timeoutMs`). */
  initTimeoutMs?: number;
}

export type BridgeSizing =
  | {
      mode: "css-variable";
      /** CSS custom property on `document.documentElement`. Defaults to `"--preferred-height"`. */
      property?: string;
    }
  | {
      mode: "observe-element";
      /** Element ID, element reference, or getter for the observed root element. Defaults to `"root"`. */
      target?: string | HTMLElement | (() => HTMLElement | null);
    };

export interface HostBridgeOptions {
  /** Client metadata sent in `ui/initialize`. */
  appInfo: BridgeAppInfo;
  /** JSON-RPC request timeout in milliseconds. */
  timeoutMs: number;
  /** Height reporting strategy for the host frame. */
  sizing: BridgeSizing;
  /** Optional tool-name prefix validation for hosts that namespace tools in `toolInfo`. */
  toolNamespace?: BridgeToolNamespace;
  /** Sync host theme (`light` / `dark`) to `document.documentElement.dataset.theme`. Defaults to `false`. */
  syncTheme?: boolean;
  /** Receive cumulative merged host context (and optional incoming delta) from `ui/initialize`, `ui/notifications/host-context-changed` and `window.openai` globals. Partial updates preserve omitted fields and reset `styles` when `theme` changes or `styles` is cleared. */
  onHostContext?: (context: BridgeHostContext, delta?: BridgeHostContext) => void;
  /** Receive tool input from `window.openai.toolInput`, `openai:set_globals` and `ui/notifications/tool-input`. */
  onToolInput?: (input: unknown) => void;
  /** Receive the cancellation reason from `ui/notifications/tool-cancelled`. */
  onToolCancelled?: (reason?: string) => void;
}

export interface BridgeToolResult {
  structuredContent?: unknown;
  isError?: boolean;
  _meta?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface HostBridge {
  /** Connect to the host and receive initial/updated tool output and optional tool-result metadata. Return `false` to ignore a partial payload so an initialization failure still delivers `null`. Returns a teardown function. */
  connect: {
    (onToolResult: (data: unknown, meta?: Record<string, unknown>) => boolean | void): () => void;
    (onToolResult: (data: unknown, meta?: Record<string, unknown>) => void): () => void;
  };
  /** Invoke a tool through `window.openai.callTool` or JSON-RPC `tools/call` and return the raw result. */
  call: (name: string, args?: Record<string, unknown>) => Promise<BridgeToolResult>;
  /** Open an external link via `window.openai.openExternal` or JSON-RPC `ui/open-link`. */
  open: (href: string) => void;
  /** Report the widget height immediately using the configured sizing mode. */
  notifyHeight: () => void;
  /** Send a user message via `window.openai.sendFollowUpMessage` or JSON-RPC `ui/message`. */
  sendMessage: (text: string) => Promise<void>;
  /** Request a display mode via `window.openai.requestDisplayMode` or JSON-RPC `ui/request-display-mode` and return `{ mode }` when the host returns a valid mode, or `{}` otherwise. */
  requestDisplayMode: (mode: BridgeDisplayMode) => Promise<{ mode?: BridgeDisplayMode }>;
}

export declare function createHostBridge(options: HostBridgeOptions): HostBridge;
