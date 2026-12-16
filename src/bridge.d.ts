export type BridgeTheme = "light" | "dark";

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
}

export interface BridgeToolResult {
  structuredContent?: unknown;
  isError?: boolean;
  _meta?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface HostBridge {
  /** Connect to the host and receive initial/updated tool output. Return `false` to ignore a partial payload so an initialization failure still delivers `null`. Returns a teardown function. */
  connect: {
    (onToolResult: (data: unknown) => boolean | void): () => void;
    (onToolResult: (data: unknown) => void): () => void;
  };
  /** Invoke a tool through `window.openai.callTool` or JSON-RPC `tools/call` and return the raw result. */
  call: (name: string, args?: Record<string, unknown>) => Promise<BridgeToolResult>;
  /** Open an external link via `window.openai.openExternal` or JSON-RPC `ui/open-link`. */
  open: (href: string) => void;
  /** Report the widget height immediately using the configured sizing mode. */
  notifyHeight: () => void;
}

export declare function createHostBridge(options: HostBridgeOptions): HostBridge;
