import { expect, test, type Frame, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type {
  BridgeHostContext,
  BridgeToolResult,
  createHostBridge,
  HostBridge,
  HostBridgeError,
  HostBridgeOptions,
} from "@heliasar/mcp-ui-kit/bridge";

interface BridgeKit {
  createHostBridge: typeof createHostBridge;
  HostBridgeError: typeof HostBridgeError;
}

declare global {
  interface Window {
    __bridgeKit?: BridgeKit;
    __bridge?: HostBridge;
    __results?: unknown[];
    __metaResults?: { data: unknown; meta?: Record<string, unknown> }[];
    __contexts?: BridgeHostContext[];
    __inputs?: unknown[];
    __cancellations?: (string | undefined)[];
    __disconnect?: () => void;
    __hostLog?: { method?: string; id?: number; params?: unknown }[];
    openai?: {
      toolOutput?: unknown;
      toolInput?: unknown;
      toolResponseMetadata?: unknown;
      theme?: "light" | "dark";
      displayMode?: "inline" | "fullscreen" | "pip";
      availableDisplayModes?: ("inline" | "fullscreen" | "pip")[];
      safeArea?: unknown;
      styles?: { variables?: Record<string, string>; css?: { fonts?: string } };
      callTool?: (name: string, args: Record<string, unknown>) => Promise<BridgeToolResult>;
      openExternal?: (arg: { href: string }) => void;
      sendFollowUpMessage?: (arg: { prompt: string }) => Promise<unknown>;
      requestDisplayMode?: (arg: { mode: string }) => Promise<unknown>;
      notifyIntrinsicHeight?: (height: number) => void;
    };
  }
}

async function mountHost(
  page: Page,
  baseURL: string,
  options?: {
    hostInfo?: { name?: string };
    hostContext?: {
      userAgent?: string;
      theme?: "light" | "dark";
      displayMode?: "inline" | "fullscreen" | "pip";
      availableDisplayModes?: ("inline" | "fullscreen" | "pip")[];
      safeAreaInsets?: { top?: number; right?: number; bottom?: number; left?: number };
      styles?: { variables?: Record<string, string>; css?: { fonts?: string } };
      toolInfo?: { tool?: { name?: string } };
      [key: string]: unknown;
    };
    toolResult?: unknown;
    toolResultParams?: Record<string, unknown>;
    respondInitialize?: boolean;
    respondCalls?: boolean;
    callResponse?: BridgeToolResult;
    initializeError?: { code: number; message: string };
    messageResponse?: unknown;
    displayModeResponse?: unknown;
  },
): Promise<Frame> {
  const config = {
    hostInfo: options?.hostInfo,
    hostContext: options?.hostContext,
    toolResult: options?.toolResult,
    toolResultParams: options?.toolResultParams,
    respondInitialize: options?.respondInitialize ?? true,
    respondCalls: options?.respondCalls ?? true,
    callResponse: options?.callResponse ?? {
      structuredContent: { ok: true },
      isError: false,
      _meta: { trace: "a" },
      meta: { trace: "b" },
    },
    initializeError: options?.initializeError,
    messageResponse: options?.messageResponse,
    displayModeResponse: options?.displayModeResponse,
  };

  await page.setContent(`
    <!doctype html>
    <style>html, body, iframe { margin: 0; border: 0; width: 100%; height: 100%; }</style>
    <iframe id="widget" src="${baseURL}/bridge.html" width="400" height="300"></iframe>
  `);
  await page.evaluate((cfg) => {
    const iframe = document.getElementById("widget") as HTMLIFrameElement;

    window.__hostLog = [];
    window.addEventListener("message", (event) => {
      if (event.source !== iframe.contentWindow || event.data?.jsonrpc !== "2.0") return;
      const { id, method, params } = event.data;

      window.__hostLog!.push({ id, method, params });

      const reply = (packet: Record<string, unknown>) =>
        iframe.contentWindow!.postMessage({ jsonrpc: "2.0", ...packet }, "*");

      if (method === "ui/initialize" && cfg.respondInitialize) {
        if (cfg.initializeError) reply({ id, error: cfg.initializeError });
        else
          reply({
            id,
            result: {
              ...(cfg.hostInfo ? { hostInfo: cfg.hostInfo } : {}),
              ...(cfg.hostContext ? { hostContext: cfg.hostContext } : {}),
            },
          });
      }
      if (method === "ui/notifications/initialized") {
        if (cfg.toolResultParams !== undefined) {
          reply({ method: "ui/notifications/tool-result", params: cfg.toolResultParams });
        } else if (cfg.toolResult !== undefined) {
          reply({
            method: "ui/notifications/tool-result",
            params: { structuredContent: cfg.toolResult },
          });
        }
      }
      if (method === "tools/call" && cfg.respondCalls) {
        reply({ id, result: cfg.callResponse });
      }
      if (method === "ui/open-link") {
        reply({ id, result: {} });
      }
      if (method === "ui/message") {
        reply({ id, result: cfg.messageResponse ?? {} });
      }
      if (method === "ui/request-display-mode") {
        const request = params as { mode?: string } | undefined;

        reply({ id, result: cfg.displayModeResponse ?? { mode: request?.mode } });
      }
    });
  }, config);

  const frame = page.frames()[1]!;

  await frame.waitForFunction(() => Boolean(window.__bridgeKit));

  return frame;
}

type SerializableBridgeOptions = Omit<
  HostBridgeOptions,
  "sizing" | "onHostContext" | "onToolInput" | "onToolCancelled"
> & {
  sizing:
    | { mode: "css-variable"; property?: string }
    | { mode: "observe-element"; target?: string };
};

async function startBridge(frame: Frame, options: SerializableBridgeOptions) {
  await frame.evaluate((opts) => {
    const bridge = window.__bridgeKit!.createHostBridge(opts);

    window.__bridge = bridge;
    window.__results = [];
    window.__disconnect = bridge.connect((data) => {
      window.__results!.push(data);
    });
  }, options);
}

async function startObservedBridge(frame: Frame, options: SerializableBridgeOptions) {
  await frame.evaluate((opts) => {
    window.__metaResults = [];
    window.__contexts = [];
    window.__inputs = [];
    window.__cancellations = [];
    const bridge = window.__bridgeKit!.createHostBridge({
      ...opts,
      onHostContext: (context) => window.__contexts!.push(context),
      onToolInput: (input) => window.__inputs!.push(input),
      onToolCancelled: (reason) => window.__cancellations!.push(reason),
    });

    window.__bridge = bridge;
    window.__results = [];
    window.__disconnect = bridge.connect((data, meta) => {
      window.__results!.push(data);
      window.__metaResults!.push({ data, meta });
    });
  }, options);
}

async function postToWidget(page: Page, method: string, params: Record<string, unknown>) {
  await page.evaluate(
    ({ method, params }) => {
      const iframe = document.getElementById("widget") as HTMLIFrameElement;

      iframe.contentWindow!.postMessage({ jsonrpc: "2.0", method, params }, "*");
    },
    { method, params },
  );
}

async function waitInitialized(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__hostLog!.some((entry) => entry.method === "ui/notifications/initialized"),
      ),
    )
    .toBe(true);
}

test("importing the bridge has no global DOM side effects until connect", async ({ page }) => {
  await page.goto("/bridge.html");
  const state = await page.evaluate(() => ({
    hasFactory: typeof window.__bridgeKit?.createHostBridge === "function",
    embedded: document.documentElement.dataset.embedded,
    fitFrame: document.documentElement.dataset.fitFrame,
    theme: document.documentElement.dataset.theme,
  }));

  expect(state).toEqual({
    hasFactory: true,
    embedded: undefined,
    fitFrame: undefined,
    theme: undefined,
  });
});

test("JSON-RPC handshake, raw tool results, open-link, and theme opt-in vs opt-out", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "demo-host" },
    hostContext: { theme: "dark" },
    toolResult: { count: 3 },
    callResponse: {
      structuredContent: { ok: false, error: "bad_state" },
      isError: true,
      _meta: { private: 1 },
      meta: { fallback: 2 },
    },
  });

  await startBridge(frame, {
    appInfo: { name: "sample-widget", version: "1.2.3" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });

  await expect.poll(() => frame.evaluate(() => window.__results)).toEqual([{ count: 3 }]);
  await expect(frame.locator("html")).toHaveAttribute("data-embedded", "");
  // Theme handling is opt-in so hosts do not alter widgets that manage their own theme.
  await expect(frame.locator("html")).not.toHaveAttribute("data-theme");

  const initMessage = await page.evaluate(() =>
    window.__hostLog!.find((entry) => entry.method === "ui/initialize"),
  );

  expect(initMessage?.params).toEqual({
    appInfo: { name: "sample-widget", version: "1.2.3" },
    appCapabilities: {},
    protocolVersion: "2026-01-26",
  });

  const rawResult = await frame.evaluate(() => window.__bridge!.call("do_work", { id: "x" }));

  expect(rawResult).toEqual({
    structuredContent: { ok: false, error: "bad_state" },
    isError: true,
    _meta: { private: 1 },
    meta: { fallback: 2 },
  });

  await frame.evaluate(() => window.__bridge!.open("https://example.invalid/item"));
  await expect
    .poll(() =>
      page.evaluate(() => window.__hostLog!.find((entry) => entry.method === "ui/open-link")),
    )
    .toMatchObject({ params: { url: "https://example.invalid/item" } });

  // Reconnect with syncTheme enabled and verify initialize + host-context-changed theme sync.
  await startBridge(frame, {
    appInfo: { name: "sample-widget", version: "1.2.3" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    syncTheme: true,
  });

  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.evaluate(() => {
    const iframe = document.getElementById("widget") as HTMLIFrameElement;

    iframe.contentWindow!.postMessage(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/host-context-changed",
        params: { theme: "light" },
      },
      "*",
    );
  });
  await expect(frame.locator("html")).toHaveAttribute("data-theme", "light");
});

test("window.openai delivers toolOutput, globals, callTool, openExternal, theme and intrinsic height", async ({
  page,
}) => {
  await page.goto("/bridge.html");
  const result = await page.evaluate(async () => {
    const heights: number[] = [];
    const opened: string[] = [];
    const calls: { name: string; args: Record<string, unknown> }[] = [];

    window.openai = {
      toolOutput: { step: 1 },
      theme: "dark",
      callTool: async (name, args) => {
        calls.push({ name, args });

        return { structuredContent: { done: true }, isError: false, _meta: { source: "openai" } };
      },
      openExternal: ({ href }) => {
        opened.push(href);
      },
      notifyIntrinsicHeight: (height) => {
        heights.push(height);
      },
    };

    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-widget", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "css-variable" },
      syncTheme: true,
    });
    const received: unknown[] = [];
    const disconnect = bridge.connect((data) => received.push(data));
    const initialTheme = document.documentElement.dataset.theme;

    // Repeated calls at the same --preferred-height do not duplicate notifications.
    bridge.notifyHeight();
    window.dispatchEvent(new Event("resize"));

    document.documentElement.style.setProperty("--preferred-height", "480px");
    bridge.notifyHeight();
    bridge.notifyHeight();

    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { toolOutput: { step: 2 }, theme: "light" } },
      }),
    );

    const callResult = await bridge.call("refresh", { page: 1 });

    bridge.open("https://example.invalid/docs");
    disconnect();

    return {
      received,
      initialTheme,
      finalTheme: document.documentElement.dataset.theme,
      heights,
      opened,
      calls,
      callResult,
    };
  });

  expect(result).toEqual({
    received: [{ step: 1 }, { step: 2 }],
    initialTheme: "dark",
    finalTheme: "light",
    heights: [320, 480],
    opened: ["https://example.invalid/docs"],
    calls: [{ name: "refresh", args: { page: 1 } }],
    callResult: { structuredContent: { done: true }, isError: false, _meta: { source: "openai" } },
  });
});

test("window.openai leaves data-theme untouched when syncTheme is false", async ({ page }) => {
  await page.goto("/bridge.html");
  const theme = await page.evaluate(() => {
    document.documentElement.dataset.theme = "light";
    window.openai = { toolOutput: { ok: true }, theme: "dark" };

    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "no-theme", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
    });
    const disconnect = bridge.connect(() => {});

    window.dispatchEvent(
      new CustomEvent("openai:set_globals", { detail: { globals: { theme: "dark" } } }),
    );
    disconnect();

    return document.documentElement.dataset.theme;
  });

  expect(theme).toBe("light");
});

test("T3 accepts late prefixed tool names, rejects unexpected names, and falls back after 20 s", async ({
  page,
  baseURL,
}) => {
  // 1. Late prefixed toolInfo delivered after call() is already pending.
  const lateFrame = await mountHost(page, baseURL!, {
    hostInfo: { name: "t3-code" },
    hostContext: {},
  });

  await startBridge(lateFrame, {
    appInfo: { name: "t3-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    toolNamespace: { prefix: "acme.", tools: ["list_items", "inspect_item"] },
  });

  await expect(lateFrame.locator("html")).toHaveAttribute("data-fit-frame", "");

  const pendingCall = lateFrame.evaluate(() => window.__bridge!.call("inspect_item", { id: 7 }));

  await page.evaluate(() => {
    const iframe = document.getElementById("widget") as HTMLIFrameElement;

    iframe.contentWindow!.postMessage(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/host-context-changed",
        params: { toolInfo: { tool: { name: "acme.list_items" } } },
      },
      "*",
    );
  });

  await expect(pendingCall).resolves.toMatchObject({ structuredContent: { ok: true } });
  const calledName = await page.evaluate(
    () =>
      (
        window.__hostLog!.find((entry) => entry.method === "tools/call")?.params as {
          name?: string;
        }
      )?.name,
  );

  expect(calledName).toBe("acme.inspect_item");

  // 2. Unexpected tool name makes calls fail without sending tools/call.
  const badFrame = await mountHost(page, baseURL!, {
    hostInfo: { name: "t3-code" },
    hostContext: { toolInfo: { tool: { name: "foreign.list_items" } } },
  });

  await startBridge(badFrame, {
    appInfo: { name: "t3-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    toolNamespace: { prefix: "acme.", tools: ["list_items", "inspect_item"] },
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__hostLog!.some((entry) => entry.method === "ui/notifications/initialized"),
      ),
    )
    .toBe(true);

  const rejected = await badFrame.evaluate(async () => {
    try {
      await window.__bridge!.call("inspect_item", {});

      return null;
    } catch (error) {
      const bridgeError = error as HostBridgeError;

      return { name: bridgeError.name, code: bridgeError.code };
    }
  });

  expect(rejected).toEqual({ name: "HostBridgeError", code: "unexpected_tool" });
  const sentCalls = await page.evaluate(() =>
    window.__hostLog!.filter((entry) => entry.method === "tools/call"),
  );

  expect(sentCalls).toEqual([]);

  // 3. No tool name after 20 s falls back to unprefixed calls.
  await page.clock.install();
  const fallbackFrame = await mountHost(page, baseURL!, {
    hostInfo: { name: "t3-code" },
    hostContext: {},
  });

  await startBridge(fallbackFrame, {
    appInfo: { name: "t3-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    toolNamespace: { prefix: "acme.", tools: ["list_items", "inspect_item"] },
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__hostLog!.some((entry) => entry.method === "ui/notifications/initialized"),
      ),
    )
    .toBe(true);

  const unprefixedCall = fallbackFrame.evaluate(() =>
    window.__bridge!.call("inspect_item", { id: 9 }),
  );

  await page.clock.runFor(20_000);
  await expect(unprefixedCall).resolves.toMatchObject({ structuredContent: { ok: true } });

  const fallbackName = await page.evaluate(
    () =>
      (
        window.__hostLog!.find((entry) => entry.method === "tools/call")?.params as {
          name?: string;
        }
      )?.name,
  );

  expect(fallbackName).toBe("inspect_item");
});

test("early T3 calls wait for initialize prefix negotiation and disconnect reports no_host", async ({
  page,
  baseURL,
}) => {
  const pageErrors: string[] = [];

  page.on("pageerror", (error) => pageErrors.push(error.message));

  // 1. Call issued before ui/initialize resolves still waits for T3 prefix negotiation.
  const earlyFrame = await mountHost(page, baseURL!, { respondInitialize: false });

  await startBridge(earlyFrame, {
    appInfo: { name: "early-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    toolNamespace: { prefix: "acme.", tools: ["list_items", "inspect_item"] },
  });

  const earlyCall = earlyFrame.evaluate(() => window.__bridge!.call("inspect_item", { id: 1 }));

  await expect
    .poll(() =>
      page.evaluate(() => window.__hostLog!.find((entry) => entry.method === "ui/initialize")),
    )
    .toBeTruthy();

  await page.evaluate(() => {
    const iframe = document.getElementById("widget") as HTMLIFrameElement;
    const init = window.__hostLog!.find((entry) => entry.method === "ui/initialize")!;

    iframe.contentWindow!.postMessage(
      {
        jsonrpc: "2.0",
        id: init.id,
        result: {
          hostInfo: { name: "t3-code" },
          hostContext: { toolInfo: { tool: { name: "acme.list_items" } } },
        },
      },
      "*",
    );
  });

  await expect(earlyCall).resolves.toMatchObject({ structuredContent: { ok: true } });
  const earlyName = await page.evaluate(
    () =>
      (
        window.__hostLog!.find((entry) => entry.method === "tools/call")?.params as {
          name?: string;
        }
      )?.name,
  );

  expect(earlyName).toBe("acme.inspect_item");

  // 2. Disconnecting while waiting for late toolInfo rejects pending calls with no_host, not unexpected_tool.
  const waitingFrame = await mountHost(page, baseURL!, {
    hostInfo: { name: "t3-code" },
    hostContext: {},
  });

  await startBridge(waitingFrame, {
    appInfo: { name: "disconnect-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    toolNamespace: { prefix: "acme.", tools: ["list_items", "inspect_item"] },
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__hostLog!.some((entry) => entry.method === "ui/notifications/initialized"),
      ),
    )
    .toBe(true);

  const disconnectCode = await waitingFrame.evaluate(async () => {
    const pending = window.__bridge!.call("inspect_item", {});

    window.__disconnect!();
    try {
      await pending;

      return null;
    } catch (error) {
      return (error as HostBridgeError).code;
    }
  });

  expect(disconnectCode).toBe("no_host");

  // 3. Disconnecting with no pending call must not emit an unhandled rejection.
  await startBridge(waitingFrame, {
    appInfo: { name: "disconnect-idle", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    toolNamespace: { prefix: "acme.", tools: ["list_items"] },
  });
  await waitingFrame.evaluate(() => window.__disconnect!());
  expect(pageErrors).toEqual([]);
});

test("falls back to unprefixed calls well before timeoutMs when ui/initialize never answers", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  const frame = await mountHost(page, baseURL!, {
    respondInitialize: false,
    respondCalls: true,
  });

  await startBridge(frame, {
    appInfo: { name: "silent-init-widget", version: "0.1.0" },
    timeoutMs: 55_000,
    sizing: { mode: "css-variable" },
    toolNamespace: { prefix: "acme.", tools: ["list_items", "inspect_item"] },
  });

  const pendingCall = frame.evaluate(() => window.__bridge!.call("inspect_item", { id: 1 }));

  await page.clock.runFor(2_000);
  await expect(pendingCall).resolves.toMatchObject({ structuredContent: { ok: true } });

  const firstCalled = await page.evaluate(
    () =>
      (
        window.__hostLog!.find((entry) => entry.method === "tools/call")?.params as {
          name?: string;
        }
      )?.name,
  );

  expect(firstCalled).toBe("inspect_item");

  // If T3 answers ui/initialize after the bounded fallback, subsequent calls still use its prefix.
  await page.evaluate(() => {
    const iframe = document.getElementById("widget") as HTMLIFrameElement;
    const init = window.__hostLog!.find((entry) => entry.method === "ui/initialize")!;

    iframe.contentWindow!.postMessage(
      {
        jsonrpc: "2.0",
        id: init.id,
        result: {
          hostInfo: { name: "t3-code" },
          hostContext: { toolInfo: { tool: { name: "acme.list_items" } } },
        },
      },
      "*",
    );
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__hostLog!.some((entry) => entry.method === "ui/notifications/initialized"),
      ),
    )
    .toBe(true);

  await expect(
    frame.evaluate(() => window.__bridge!.call("inspect_item", { id: 2 })),
  ).resolves.toMatchObject({
    structuredContent: { ok: true },
  });

  const calledNames = await page.evaluate(() =>
    window
      .__hostLog!.filter((entry) => entry.method === "tools/call")
      .map((entry) => (entry.params as { name?: string }).name),
  );

  expect(calledNames).toEqual(["inspect_item", "acme.inspect_item"]);
});

test("connect delivers null after ui/initialize fails when callbacks ignore partial output", async ({
  page,
  baseURL,
}) => {
  // 1. Callback returns false for partial window.openai.toolOutput -> initialize failure delivers null.
  const partialOpenaiFrame = await mountHost(page, baseURL!, {
    initializeError: { code: -32601, message: "Unsupported" },
  });

  await partialOpenaiFrame.evaluate(() => {
    window.openai = { toolOutput: { ok: true } };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "filter-widget", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "css-variable" },
    });

    window.__results = [];
    window.__disconnect = bridge.connect((data) => {
      const value = data as { status?: string; ok?: boolean } | null;
      if (value && !value.status && value.ok) return false;
      window.__results!.push(data);
    });
  });

  await expect.poll(() => partialOpenaiFrame.evaluate(() => window.__results)).toEqual([null]);

  // 2. Callback returns false for partial openai:set_globals -> initialize failure delivers null.
  const partialGlobalsFrame = await mountHost(page, baseURL!, { respondInitialize: false });

  await partialGlobalsFrame.evaluate(() => {
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "filter-globals", version: "0.1.0" },
      timeoutMs: 120,
      sizing: { mode: "css-variable" },
    });

    window.__results = [];
    window.__disconnect = bridge.connect((data) => {
      const value = data as { status?: string; ok?: boolean } | null;
      if (value && !value.status && value.ok) return false;
      window.__results!.push(data);
    });
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", { detail: { globals: { toolOutput: { ok: true } } } }),
    );
  });

  await expect.poll(() => partialGlobalsFrame.evaluate(() => window.__results)).toEqual([null]);

  // 3. Callback returning undefined accepts the output and suppresses null on initialize failure.
  const acceptedFrame = await mountHost(page, baseURL!, {
    initializeError: { code: -32601, message: "Unsupported" },
  });

  await acceptedFrame.evaluate(() => {
    window.openai = { toolOutput: { status: "ready" } };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "accept-default", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "css-variable" },
    });

    window.__results = [];
    window.__disconnect = bridge.connect((data) => {
      window.__results!.push(data);
    });
  });

  await expect
    .poll(() => acceptedFrame.evaluate(() => window.__results))
    .toEqual([{ status: "ready" }]);
  await page.waitForTimeout(100);
  expect(await acceptedFrame.evaluate(() => window.__results)).toEqual([{ status: "ready" }]);
});

test("rejects postMessage events whose source is not window.parent", async ({ page, baseURL }) => {
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "t3-code" },
    hostContext: {},
    respondCalls: false,
  });

  await startBridge(frame, {
    appInfo: { name: "source-check", version: "0.1.0" },
    timeoutMs: 250,
    sizing: { mode: "css-variable" },
    syncTheme: true,
    toolNamespace: { prefix: "acme.", tools: ["list_items"] },
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__hostLog!.some((entry) => entry.method === "ui/notifications/initialized"),
      ),
    )
    .toBe(true);

  // Send spoofed messages from window itself and from a child iframe inside the widget.
  await frame.evaluate(async () => {
    const child = document.createElement("iframe");

    child.srcdoc = `<script>
      parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { spoof: "child" } } }, "*");
      parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/host-context-changed", params: { theme: "dark", toolInfo: { tool: { name: "evil.tool" } } } }, "*");
      parent.postMessage({ jsonrpc: "2.0", id: 2, result: { structuredContent: { spoof: "rpc" } } }, "*");
    </script>`;
    document.body.append(child);
    window.postMessage(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: { structuredContent: { spoof: "self" } },
      },
      "*",
    );
    window.postMessage(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/host-context-changed",
        params: { theme: "dark", toolInfo: { tool: { name: "evil.tool" } } },
      },
      "*",
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
  });

  expect(await frame.evaluate(() => window.__results)).toEqual([]);
  await expect(frame.locator("html")).not.toHaveAttribute("data-theme");

  // Deliver the legitimate tool name from window.parent and verify the spoofed one was ignored.
  const callPromise = frame.evaluate(async () => {
    try {
      await window.__bridge!.call("list_items", {});

      return "resolved";
    } catch (error) {
      return (error as HostBridgeError).code;
    }
  });

  await page.evaluate(() => {
    const iframe = document.getElementById("widget") as HTMLIFrameElement;

    iframe.contentWindow!.postMessage(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/host-context-changed",
        params: { toolInfo: { tool: { name: "acme.list_items" } } },
      },
      "*",
    );
  });

  // The call should reach tools/call as acme.list_items and then time out (not fail as unexpected_tool).
  await expect(callPromise).resolves.toBe("timeout");
  const called = await page.evaluate(
    () =>
      (
        window.__hostLog!.find((entry) => entry.method === "tools/call")?.params as {
          name?: string;
        }
      )?.name,
  );

  expect(called).toBe("acme.list_items");
});

test("Grok sandbox fixes inline iframe display and sets fitFrame for Grok web and grok-bot", async ({
  page,
}) => {
  const bridgeSource = readFileSync("src/bridge.js", "utf8");
  const inlined = `<!doctype html><script type="module">
${bridgeSource.replaceAll(/\bexport\s+/g, "")}
window.__bridgeKit = { createHostBridge, HostBridgeError };
</script><div id="root"></div>`;

  for (const scenario of ["grok-web", "grok-bot", "other"] as const) {
    const origin =
      scenario === "grok-web" ? "https://mcp-sandbox.grokusercontent.com" : "https://host.invalid";

    await page.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><style>html, body, iframe { margin: 0; border: 0; width: 100%; height: 100%; }</style><iframe id="widget"></iframe>`,
      }),
    );
    await page.goto(origin);
    await page.evaluate(
      ({ html, scenario }) => {
        const iframe = document.getElementById("widget") as HTMLIFrameElement;

        window.addEventListener("message", (event) => {
          if (event.source !== iframe.contentWindow || event.data?.jsonrpc !== "2.0") return;
          if (event.data.method === "ui/initialize") {
            iframe.contentWindow!.postMessage(
              {
                jsonrpc: "2.0",
                id: event.data.id,
                result: {
                  hostInfo: { name: scenario },
                  hostContext: { userAgent: scenario },
                },
              },
              "*",
            );
          }
          if (event.data.method === "ui/notifications/initialized") {
            iframe.dataset.ready = "";
          }
        });
        iframe.srcdoc = html;
      },
      { html: inlined, scenario },
    );

    const frame = page.frames()[1]!;

    await frame.waitForFunction(() => Boolean(window.__bridgeKit));
    await startBridge(frame, {
      appInfo: { name: "grok-widget", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "css-variable" },
    });
    await page.locator("iframe[data-ready]").waitFor();

    const display = await page.locator("#widget").evaluate((el) => getComputedStyle(el).display);
    const fitFrame = await frame
      .locator("html")
      .evaluate((el) => el.hasAttribute("data-fit-frame"));

    expect(display).toBe(scenario === "grok-web" ? "block" : "inline");
    expect(fitFrame).toBe(scenario !== "other");
    await page.unroute("**/*");
  }
});

test("both sizing modes report height accurately and css-variable deduplicates repeats", async ({
  page,
  baseURL,
}) => {
  // 1. css-variable mode: deduplicates identical heights across resize events.
  const cssFrame = await mountHost(page, baseURL!);

  await startBridge(cssFrame, {
    appInfo: { name: "fixed-card", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable", property: "--preferred-height" },
  });

  const sizeEvents = () =>
    page.evaluate(() =>
      window
        .__hostLog!.filter((entry) => entry.method === "ui/notifications/size-changed")
        .map((entry) => (entry.params as { height: number }).height),
    );

  await expect.poll(sizeEvents).toEqual([320]);
  await cssFrame.evaluate(() => {
    window.dispatchEvent(new Event("resize"));
    window.__bridge!.notifyHeight();
  });
  await expect.poll(sizeEvents).toEqual([320]);

  await cssFrame.evaluate(() => {
    document.documentElement.style.setProperty("--preferred-height", "512px");
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("resize"));
  });
  await expect.poll(sizeEvents).toEqual([320, 512]);

  // 2. observe-element mode: ResizeObserver tracks #root height changes.
  const obsFrame = await mountHost(page, baseURL!);

  await startBridge(obsFrame, {
    appInfo: { name: "growing-card", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "observe-element" },
  });

  await expect.poll(() => sizeEvents().then((list) => list.at(-1))).toBe(180);

  await obsFrame.evaluate(() => {
    document.getElementById("root")!.style.height = "245.2px";
  });
  await expect.poll(() => sizeEvents().then((list) => list.at(-1))).toBe(246);
});

test("request timeouts and initialize RPC errors report null and surface HostBridgeError", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    respondInitialize: false,
    respondCalls: false,
  });

  await startBridge(frame, {
    appInfo: { name: "timeout-widget", version: "0.1.0" },
    timeoutMs: 120,
    sizing: { mode: "css-variable" },
  });

  await expect.poll(() => frame.evaluate(() => window.__results)).toEqual([null]);

  const callCode = await frame.evaluate(async () => {
    try {
      await window.__bridge!.call("slow_tool", {});

      return null;
    } catch (error) {
      return (error as HostBridgeError).code;
    }
  });

  expect(callCode).toBe("timeout");

  const errorFrame = await mountHost(page, baseURL!, {
    initializeError: { code: -32601, message: "Unsupported method" },
  });

  await startBridge(errorFrame, {
    appInfo: { name: "error-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });

  await expect.poll(() => errorFrame.evaluate(() => window.__results)).toEqual([null]);
  const initializedSent = await page.evaluate(() =>
    window.__hostLog!.some((entry) => entry.method === "ui/notifications/initialized"),
  );

  expect(initializedSent).toBe(false);
});

test("MCP Apps tool-result forwards _meta metadata and delivers _meta-only payloads", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-host" },
    toolResultParams: {
      structuredContent: { mail: "inbox" },
      _meta: { view: "list", count: 2 },
    },
  });

  await startObservedBridge(frame, {
    appInfo: { name: "meta-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });

  await expect
    .poll(() => frame.evaluate(() => window.__metaResults))
    .toEqual([{ data: { mail: "inbox" }, meta: { view: "list", count: 2 } }]);

  const metaOnlyFrame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-host" },
    toolResultParams: { _meta: { mail: "thread", threadId: "T-1" } },
  });

  await startObservedBridge(metaOnlyFrame, {
    appInfo: { name: "meta-only-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });

  await expect.poll(() => metaOnlyFrame.evaluate(() => window.__metaResults!.length)).toBe(1);
  expect(
    await metaOnlyFrame.evaluate(() => {
      const entry = window.__metaResults![0]!;

      return { dataUndefined: entry.data === undefined, meta: entry.meta };
    }),
  ).toEqual({ dataUndefined: true, meta: { mail: "thread", threadId: "T-1" } });

  // Non-record _meta is normalized to undefined while the tool-result notification still delivers.
  const invalidMetaFrame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-host" },
    toolResultParams: { _meta: "not-a-record" },
  });

  await startObservedBridge(invalidMetaFrame, {
    appInfo: { name: "invalid-meta-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });
  await expect
    .poll(() => invalidMetaFrame.evaluate(() => window.__metaResults))
    .toEqual([{ data: undefined, meta: undefined }]);
});

test("window.openai delivers toolResponseMetadata with toolOutput and metadata-only updates", async ({
  page,
}) => {
  await page.goto("/bridge.html");
  const result = await page.evaluate(async () => {
    window.openai = {
      toolOutput: { mail: "inbox" },
      toolResponseMetadata: { view: "list" },
    };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-meta", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
    });
    const received: { data: unknown; meta?: Record<string, unknown> }[] = [];
    const disconnect = bridge.connect((data, meta) => {
      received.push({ data, meta });
    });

    window.openai.toolOutput = undefined;
    window.openai.toolResponseMetadata = { view: "thread" };
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { toolResponseMetadata: { view: "thread" } } },
      }),
    );
    window.openai.toolOutput = { mail: "sent" };
    window.openai.toolResponseMetadata = { view: "sent" };
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: {
          globals: { toolOutput: { mail: "sent" }, toolResponseMetadata: { view: "sent" } },
        },
      }),
    );
    // Non-record metadata is ignored; toolOutput alone still delivers with undefined meta.
    window.openai.toolOutput = { mail: "draft" };
    window.openai.toolResponseMetadata = "nope";
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { toolOutput: { mail: "draft" }, toolResponseMetadata: "nope" } },
      }),
    );
    // Neither a valid metadata record nor toolOutput: no delivery.
    window.openai.toolOutput = undefined;
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { toolResponseMetadata: "nope" } },
      }),
    );
    disconnect();

    return received.map((entry) => ({
      hasData: entry.data !== undefined,
      data: entry.data ?? null,
      meta: entry.meta ?? null,
    }));
  });

  expect(result).toEqual([
    { hasData: true, data: { mail: "inbox" }, meta: { view: "list" } },
    { hasData: false, data: null, meta: { view: "thread" } },
    { hasData: true, data: { mail: "sent" }, meta: { view: "sent" } },
    { hasData: true, data: { mail: "draft" }, meta: null },
  ]);

  // Initial globals with only metadata also deliver (undefined, meta).
  const metaOnly = await page.evaluate(async () => {
    window.openai = { toolResponseMetadata: { view: "initial-only" } };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-meta-only", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
    });
    const received: { data: unknown; meta?: Record<string, unknown> }[] = [];
    const disconnect = bridge.connect((data, meta) => {
      received.push({ data, meta });
    });

    disconnect();

    return received.map((entry) => ({
      dataUndefined: entry.data === undefined,
      meta: entry.meta,
    }));
  });

  expect(metaOnly).toEqual([{ dataUndefined: true, meta: { view: "initial-only" } }]);
});

test("MCP Apps host context is reported on initialize and host-context-changed", async ({
  page,
  baseURL,
}) => {
  const initialContext = {
    theme: "dark" as const,
    displayMode: "inline" as const,
    availableDisplayModes: ["inline", "fullscreen"] as ("inline" | "fullscreen" | "pip")[],
    safeAreaInsets: { top: 1, right: 2, bottom: 3, left: 4 },
    styles: {
      variables: { "--accent": "#ff0000" },
      css: { fonts: "https://fonts.invalid/fonts.css" },
    },
  };
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-host" },
    hostContext: initialContext,
  });

  await startObservedBridge(frame, {
    appInfo: { name: "context-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
    syncTheme: true,
  });

  await expect
    .poll(() => frame.evaluate(() => window.__contexts))
    .toEqual([{ ...initialContext, raw: initialContext }]);
  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");

  const update = {
    theme: "light" as const,
    displayMode: "fullscreen" as const,
    availableDisplayModes: ["inline", "pip"] as ("inline" | "fullscreen" | "pip")[],
    safeAreaInsets: { top: 10, right: 0, bottom: 12, left: 0 },
    styles: {
      variables: { "--accent": "#00ff00" },
      css: { fonts: "https://fonts.invalid/updated.css" },
    },
  };

  await postToWidget(page, "ui/notifications/host-context-changed", update);
  await expect
    .poll(() => frame.evaluate(() => window.__contexts))
    .toEqual([
      { ...initialContext, raw: initialContext },
      { ...update, raw: update },
    ]);
  await expect(frame.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await frame.evaluate(() => window.__results)).toEqual([]);
});

test("window.openai host context, tool input and metadata fire from globals", async ({ page }) => {
  await page.goto("/bridge.html");
  const result = await page.evaluate(() => {
    const initial = {
      theme: "dark" as const,
      displayMode: "inline" as const,
      availableDisplayModes: ["inline", "fullscreen"] as ("inline" | "fullscreen" | "pip")[],
      safeArea: { insets: { top: 1, right: 2, bottom: 3, left: 4 } },
      styles: {
        variables: { "--accent": "#111111" },
        css: { fonts: "https://fonts.invalid/a.css" },
      },
      toolInput: { threadId: "T-1" },
      toolOutput: { mail: "inbox" },
      toolResponseMetadata: { view: "list" },
    };

    window.openai = initial;
    const contexts: BridgeHostContext[] = [];
    const inputs: unknown[] = [];
    const cancellations: (string | undefined)[] = [];
    const results: { data: unknown; meta?: Record<string, unknown> }[] = [];
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-context", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
      onHostContext: (context) => contexts.push(context),
      onToolInput: (input) => inputs.push(input),
      onToolCancelled: (reason) => cancellations.push(reason),
    });
    const disconnect = bridge.connect((data, meta) => {
      results.push({ data, meta });
    });

    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: {
          globals: {
            theme: "light",
            displayMode: "fullscreen",
            availableDisplayModes: ["inline", "fullscreen", "pip"],
            safeArea: { insets: { top: 5, right: 6, bottom: 7, left: 8 } },
            styles: {
              variables: { "--accent": "#222222" },
              css: { fonts: "https://fonts.invalid/b.css" },
            },
            toolInput: { threadId: "T-2" },
          },
        },
      }),
    );
    // A globals update with no host-context fields does not re-fire onHostContext.
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: {
          globals: { toolOutput: { mail: "thread" }, toolResponseMetadata: { view: "thread" } },
        },
      }),
    );
    // A changed safe area alone fires onHostContext again.
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { safeArea: { insets: { top: 0, right: 0, bottom: 0, left: 0 } } } },
      }),
    );
    disconnect();

    return {
      contexts,
      inputs,
      cancellations,
      results: results.map((entry) => ({
        dataUndefined: entry.data === undefined,
        data: entry.data ?? null,
        meta: entry.meta ?? null,
      })),
    };
  });

  expect(result.contexts).toEqual([
    {
      theme: "dark",
      displayMode: "inline",
      availableDisplayModes: ["inline", "fullscreen"],
      safeAreaInsets: { top: 1, right: 2, bottom: 3, left: 4 },
      styles: {
        variables: { "--accent": "#111111" },
        css: { fonts: "https://fonts.invalid/a.css" },
      },
      raw: {
        theme: "dark",
        displayMode: "inline",
        availableDisplayModes: ["inline", "fullscreen"],
        safeArea: { insets: { top: 1, right: 2, bottom: 3, left: 4 } },
        styles: {
          variables: { "--accent": "#111111" },
          css: { fonts: "https://fonts.invalid/a.css" },
        },
        toolInput: { threadId: "T-1" },
        toolOutput: { mail: "inbox" },
        toolResponseMetadata: { view: "list" },
      },
    },
    {
      theme: "light",
      displayMode: "fullscreen",
      availableDisplayModes: ["inline", "fullscreen", "pip"],
      safeAreaInsets: { top: 5, right: 6, bottom: 7, left: 8 },
      styles: {
        variables: { "--accent": "#222222" },
        css: { fonts: "https://fonts.invalid/b.css" },
      },
      raw: {
        theme: "light",
        displayMode: "fullscreen",
        availableDisplayModes: ["inline", "fullscreen", "pip"],
        safeArea: { insets: { top: 5, right: 6, bottom: 7, left: 8 } },
        styles: {
          variables: { "--accent": "#222222" },
          css: { fonts: "https://fonts.invalid/b.css" },
        },
        toolInput: { threadId: "T-2" },
        toolOutput: { mail: "inbox" },
        toolResponseMetadata: { view: "list" },
      },
    },
    {
      theme: "light",
      displayMode: "fullscreen",
      availableDisplayModes: ["inline", "fullscreen", "pip"],
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      styles: {
        variables: { "--accent": "#222222" },
        css: { fonts: "https://fonts.invalid/b.css" },
      },
      raw: {
        theme: "light",
        displayMode: "fullscreen",
        availableDisplayModes: ["inline", "fullscreen", "pip"],
        safeArea: { insets: { top: 0, right: 0, bottom: 0, left: 0 } },
        styles: {
          variables: { "--accent": "#222222" },
          css: { fonts: "https://fonts.invalid/b.css" },
        },
        toolInput: { threadId: "T-2" },
        toolOutput: { mail: "inbox" },
        toolResponseMetadata: { view: "list" },
      },
    },
  ]);
  expect(result.inputs).toEqual([{ threadId: "T-1" }, { threadId: "T-2" }]);
  expect(result.cancellations).toEqual([]);
  expect(result.results).toEqual([
    { dataUndefined: false, data: { mail: "inbox" }, meta: { view: "list" } },
    { dataUndefined: false, data: { mail: "thread" }, meta: { view: "thread" } },
  ]);
});

test("MCP Apps tool-input and tool-cancelled callbacks fire with expected payloads", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-host" },
    hostContext: {},
  });

  await startObservedBridge(frame, {
    appInfo: { name: "lifecycle-widget", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });
  await waitInitialized(page);

  await postToWidget(page, "ui/notifications/tool-input", { arguments: { threadId: "T-1" } });
  await expect.poll(() => frame.evaluate(() => window.__inputs)).toEqual([{ threadId: "T-1" }]);

  // When params.arguments is absent, the params object itself is delivered.
  await postToWidget(page, "ui/notifications/tool-input", { threadId: "T-2" });
  await expect
    .poll(() => frame.evaluate(() => window.__inputs))
    .toEqual([{ threadId: "T-1" }, { threadId: "T-2" }]);

  await postToWidget(page, "ui/notifications/tool-cancelled", { reason: "user_cancelled" });
  await postToWidget(page, "ui/notifications/tool-cancelled", {});
  await expect.poll(() => frame.evaluate(() => window.__cancellations!.length)).toBe(2);
  expect(
    await frame.evaluate(() =>
      window.__cancellations!.map((reason) => ({
        defined: reason !== undefined,
        value: reason ?? null,
      })),
    ),
  ).toEqual([
    { defined: true, value: "user_cancelled" },
    { defined: false, value: null },
  ]);
  expect(await frame.evaluate(() => window.__results)).toEqual([]);
  expect(await frame.evaluate(() => window.__contexts)).toEqual([{ raw: {} }]);
});

test("MCP Apps sendMessage and requestDisplayMode use JSON-RPC and normalize results", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    messageResponse: { isError: false },
    displayModeResponse: { mode: "inline", extra: "ignored" },
  });

  await startBridge(frame, {
    appInfo: { name: "apps-actions", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });

  const displayResult = await frame.evaluate(async () => {
    await window.__bridge!.sendMessage("Summarize this thread");

    return window.__bridge!.requestDisplayMode("fullscreen");
  });

  expect(displayResult).toEqual({ mode: "inline" });
  const messageRequest = await page.evaluate(() =>
    window.__hostLog!.find((entry) => entry.method === "ui/message"),
  );
  const displayRequest = await page.evaluate(() =>
    window.__hostLog!.find((entry) => entry.method === "ui/request-display-mode"),
  );

  expect(messageRequest?.params).toEqual({
    role: "user",
    content: [{ type: "text", text: "Summarize this thread" }],
  });
  expect(displayRequest?.params).toEqual({ mode: "fullscreen" });

  // Missing/invalid host modes return `{}` rather than pretending the requested mode was granted.
  const fallbackFrame = await mountHost(page, baseURL!, { displayModeResponse: { mode: "bogus" } });

  await startBridge(fallbackFrame, {
    appInfo: { name: "apps-actions-fallback", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });
  await expect(
    fallbackFrame.evaluate(() => window.__bridge!.requestDisplayMode("pip")),
  ).resolves.toEqual({});
});

test("window.openai sendMessage and requestDisplayMode use host actions and normalize mode", async ({
  page,
}) => {
  await page.goto("/bridge.html");
  const result = await page.evaluate(async () => {
    const prompts: string[] = [];
    const modes: string[] = [];
    let response: unknown = { mode: "fullscreen", extra: "ignored" };

    window.openai = {
      sendFollowUpMessage: async ({ prompt }) => {
        prompts.push(prompt);
      },
      requestDisplayMode: async ({ mode }) => {
        modes.push(mode);

        return response;
      },
    };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-actions", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
    });
    const disconnect = bridge.connect(() => {});

    await bridge.sendMessage("Show unread mail");
    const granted = await bridge.requestDisplayMode("fullscreen");

    response = { mode: "bogus" };
    const invalid = await bridge.requestDisplayMode("inline");

    response = undefined;
    const missing = await bridge.requestDisplayMode("pip");

    disconnect();

    return { prompts, modes, granted, invalid, missing };
  });

  expect(result).toEqual({
    prompts: ["Show unread mail"],
    modes: ["fullscreen", "inline", "pip"],
    granted: { mode: "fullscreen" },
    invalid: {},
    missing: {},
  });
});

test("window.openai null placeholders do not deliver empty results or inputs", async ({ page }) => {
  await page.goto("/bridge.html");
  const counts = await page.evaluate(() => {
    let outputs = 0;
    let inputs = 0;

    window.openai = {
      theme: "dark",
      toolInput: null,
      toolOutput: null,
      toolResponseMetadata: null,
    };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-nulls", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
      onToolInput: () => {
        inputs += 1;
      },
    });
    const disconnect = bridge.connect(() => {
      outputs += 1;
    });

    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: {
          globals: {
            toolInput: null,
            toolOutput: null,
            toolResponseMetadata: null,
          },
        },
      }),
    );
    disconnect();

    return { outputs, inputs };
  });

  expect(counts).toEqual({ outputs: 0, inputs: 0 });
});

test("sendMessage and requestDisplayMode reject with no_host when disconnected", async ({
  page,
}) => {
  await page.goto("/bridge.html");
  const result = await page.evaluate(async () => {
    const collect = async () => {
      const bridge = window.__bridgeKit!.createHostBridge({
        appInfo: { name: "standalone", version: "0.1.0" },
        timeoutMs: 5000,
        sizing: { mode: "observe-element" },
      });
      const errors: { name: string; code: string }[] = [];

      try {
        await bridge.sendMessage("hello");
      } catch (error) {
        const bridgeError = error as HostBridgeError;

        errors.push({ name: bridgeError.name, code: bridgeError.code });
      }
      try {
        await bridge.requestDisplayMode("fullscreen");
      } catch (error) {
        const bridgeError = error as HostBridgeError;

        errors.push({ name: bridgeError.name, code: bridgeError.code });
      }

      return errors;
    };
    const withoutOpenAI = await collect();

    window.openai = { theme: "dark" };
    const withoutOpenAIActions = await collect();

    delete window.openai;

    return { withoutOpenAI, withoutOpenAIActions };
  });

  expect(result).toEqual({
    withoutOpenAI: [
      { name: "HostBridgeError", code: "no_host" },
      { name: "HostBridgeError", code: "no_host" },
    ],
    withoutOpenAIActions: [
      { name: "HostBridgeError", code: "no_host" },
      { name: "HostBridgeError", code: "no_host" },
    ],
  });
});

test("one-argument connect callbacks remain compatible with metadata-bearing results", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-host" },
    toolResultParams: { structuredContent: { mail: "inbox" }, _meta: { view: "list" } },
  });

  await frame.evaluate(() => {
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "legacy-widget", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "css-variable" },
    });

    window.__results = [];
    window.__disconnect = bridge.connect((data) => {
      window.__results!.push(data);
    });
  });

  await expect.poll(() => frame.evaluate(() => window.__results)).toEqual([{ mail: "inbox" }]);

  await page.goto("/bridge.html");
  const openaiResult = await page.evaluate(async () => {
    window.openai = { toolOutput: { mail: "thread" }, toolResponseMetadata: { view: "thread" } };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "legacy-openai", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
    });
    const received: unknown[] = [];
    const disconnect = bridge.connect((data) => received.push(data));

    disconnect();

    return received;
  });

  expect(openaiResult).toEqual([{ mail: "thread" }]);

  // A legacy one-argument callback ignores metadata-only OpenAI globals so init failure still delivers null.
  const filtered = await mountHost(page, baseURL!, {
    initializeError: { code: -32601, message: "Unsupported" },
  });

  await filtered.evaluate(() => {
    window.openai = { toolResponseMetadata: { view: "stale" } };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "legacy-filter", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "css-variable" },
    });

    window.__results = [];
    window.__disconnect = bridge.connect((data) => {
      window.__results!.push(data);
    });
  });
  await expect.poll(() => filtered.evaluate(() => window.__results)).toEqual([null]);
});

test("content-only tool-result still notifies widget and disconnect in onHostContext stops follow-up callbacks", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-content-only" },
    toolResultParams: { content: [{ type: "text", text: "error only" }], isError: true },
  });

  await startObservedBridge(frame, {
    appInfo: { name: "content-only", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });
  await expect
    .poll(() => frame.evaluate(() => window.__metaResults))
    .toEqual([{ data: undefined, meta: undefined }]);

  await page.goto("/bridge.html");
  const afterDisconnect = await page.evaluate(() => {
    let inputs = 0;
    let outputs = 0;
    let disconnect: (() => void) | undefined;

    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "disconnect-in-context", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
      onHostContext: () => disconnect?.(),
      onToolInput: () => {
        inputs += 1;
      },
    });

    disconnect = bridge.connect((data, meta) => {
      if (data !== undefined || meta !== undefined) outputs += 1;
    });
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: {
          globals: { theme: "dark", toolInput: { q: "x" }, toolOutput: { ok: true } },
        },
      }),
    );

    return { inputs, outputs };
  });

  expect(afterDisconnect).toEqual({ inputs: 0, outputs: 0 });
});

test("sendMessage rejects with rpc_error when MCP Apps host answers isError true", async ({
  page,
  baseURL,
}) => {
  const frame = await mountHost(page, baseURL!, {
    messageResponse: { isError: true },
  });

  await startBridge(frame, {
    appInfo: { name: "apps-message-refused", version: "0.1.0" },
    timeoutMs: 5000,
    sizing: { mode: "css-variable" },
  });

  const error = await frame.evaluate(async () => {
    try {
      await window.__bridge!.sendMessage("Denied prompt");

      return null;
    } catch (caught) {
      const bridgeError = caught as HostBridgeError;

      return { name: bridgeError.name, code: bridgeError.code };
    }
  });

  expect(error).toEqual({ name: "HostBridgeError", code: "rpc_error" });
});

test("openai:set_globals partial deltas pair sibling fields and ignore empty metadata", async ({
  page,
}) => {
  await page.goto("/bridge.html");
  const result = await page.evaluate(() => {
    const deliveries: { data: unknown; meta?: Record<string, unknown> }[] = [];
    const contexts: BridgeHostContext[] = [];

    window.openai = {
      toolOutput: null,
      toolResponseMetadata: {},
      styles: { variables: {} },
    };
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-partial-deltas", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
      onHostContext: (ctx) => contexts.push(ctx),
    });
    const disconnect = bridge.connect((data, meta) => {
      deliveries.push({ data, meta });
    });

    // Empty initial metadata + empty styles.variables must not fire either callback.
    const afterMount = { deliveries: deliveries.length, contexts: contexts.length };

    // Simulate ChatGPT updating window.openai before dispatching a partial delta.
    window.openai.toolOutput = { items: [1] };
    window.openai.toolResponseMetadata = { correlationId: "c1" };
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { toolResponseMetadata: { correlationId: "c1" } } },
      }),
    );

    window.openai.toolOutput = { items: [1, 2] };
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { toolOutput: { items: [1, 2] } } },
      }),
    );

    // Unrelated theme delta must not re-deliver tool output.
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { theme: "dark" } },
      }),
    );

    disconnect();

    return { afterMount, deliveries, contextCount: contexts.length };
  });

  expect(result).toEqual({
    afterMount: { deliveries: 0, contexts: 0 },
    deliveries: [
      { data: { items: [1] }, meta: { correlationId: "c1" } },
      { data: { items: [1, 2] }, meta: { correlationId: "c1" } },
    ],
    contextCount: 1,
  });
});

test("observe-element reports laid-out height to window.openai.notifyIntrinsicHeight without ui/initialize", async ({
  page,
}) => {
  await page.goto("/bridge.html");
  const result = await page.evaluate(async () => {
    const heights: number[] = [];

    window.openai = {
      notifyIntrinsicHeight: (height) => heights.push(height),
    };

    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "openai-observe", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "observe-element" },
    });
    const disconnect = bridge.connect(() => {});

    // Deduplicates identical heights on manual notifyHeight.
    bridge.notifyHeight();

    // Tracks #root resize through ResizeObserver.
    document.getElementById("root")!.style.height = "245.2px";
    await new Promise((resolve) => setTimeout(resolve, 60));

    // Re-reports on openai:set_globals (e.g. fresh host mount/output).
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", {
        detail: { globals: { toolOutput: { refreshed: true } } },
      }),
    );

    disconnect();
    document.getElementById("root")!.style.height = "310px";
    await new Promise((resolve) => setTimeout(resolve, 60));

    return heights;
  });

  expect(result).toEqual([180, 246, 246]);
});

test("onHostContext merges partial deltas cumulatively and resets styles on theme switch or explicit clear", async ({
  page,
  baseURL,
}) => {
  const initialContext = {
    theme: "dark" as const,
    displayMode: "inline" as const,
    availableDisplayModes: ["inline", "fullscreen"] as ("inline" | "fullscreen" | "pip")[],
    safeAreaInsets: { top: 4, right: 0, bottom: 8, left: 0 },
    styles: {
      variables: { "--color-background-primary": "#111111", "--color-text-primary": "#eeeeee" },
      css: { fonts: "https://fonts.invalid/a.css" },
    },
    locale: "en-US",
  };
  const frame = await mountHost(page, baseURL!, {
    hostInfo: { name: "apps-host" },
    hostContext: initialContext,
  });

  await frame.evaluate(() => {
    const events: { context: BridgeHostContext; delta?: BridgeHostContext }[] = [];
    const bridge = window.__bridgeKit!.createHostBridge({
      appInfo: { name: "context-merge", version: "0.1.0" },
      timeoutMs: 5000,
      sizing: { mode: "css-variable" },
      onHostContext: (context, delta) => events.push({ context, delta }),
    });

    (window as unknown as { __contextEvents?: typeof events }).__contextEvents = events;
    window.__disconnect = bridge.connect(() => {});
  });
  await waitInitialized(page);

  // 1. Partial displayMode update preserves theme, availableDisplayModes, safeAreaInsets, styles, and locale.
  await postToWidget(page, "ui/notifications/host-context-changed", { displayMode: "fullscreen" });
  // 2. Same-theme variables update replaces variables while preserving css.fonts.
  await postToWidget(page, "ui/notifications/host-context-changed", {
    styles: { variables: { "--color-text-primary": "#ffffff" } },
  });
  // 3. Theme flip clears stale dark-theme styles while keeping displayMode and locale.
  await postToWidget(page, "ui/notifications/host-context-changed", { theme: "light" });
  // 4. Setting light styles then explicitly clearing them drops styles cleanly.
  await postToWidget(page, "ui/notifications/host-context-changed", {
    styles: { variables: { "--color-background-primary": "#fafafa" } },
  });
  await postToWidget(page, "ui/notifications/host-context-changed", {
    styles: { variables: {} },
  });

  await expect
    .poll(() =>
      frame.evaluate(
        () => (window as unknown as { __contextEvents?: unknown[] }).__contextEvents!.length,
      ),
    )
    .toBe(6);

  const events = await frame.evaluate(
    () =>
      (
        window as unknown as {
          __contextEvents?: { context: BridgeHostContext; delta?: BridgeHostContext }[];
        }
      ).__contextEvents!,
  );

  expect(events[1]).toEqual({
    context: {
      theme: "dark",
      displayMode: "fullscreen",
      availableDisplayModes: ["inline", "fullscreen"],
      safeAreaInsets: { top: 4, right: 0, bottom: 8, left: 0 },
      styles: {
        variables: { "--color-background-primary": "#111111", "--color-text-primary": "#eeeeee" },
        css: { fonts: "https://fonts.invalid/a.css" },
      },
      raw: { ...initialContext, displayMode: "fullscreen" },
    },
    delta: {
      displayMode: "fullscreen",
      raw: { displayMode: "fullscreen" },
    },
  });

  expect(events[2]!.context.styles).toEqual({
    variables: { "--color-text-primary": "#ffffff" },
    css: { fonts: "https://fonts.invalid/a.css" },
  });

  expect(events[3]!.context).toMatchObject({
    theme: "light",
    displayMode: "fullscreen",
    availableDisplayModes: ["inline", "fullscreen"],
    safeAreaInsets: { top: 4, right: 0, bottom: 8, left: 0 },
  });
  expect(events[3]!.context.styles).toBeUndefined();
  expect(events[3]!.context.raw?.locale).toBe("en-US");
  expect(events[3]!.delta).toEqual({ theme: "light", raw: { theme: "light" } });

  expect(events[4]!.context.styles).toEqual({
    variables: { "--color-background-primary": "#fafafa" },
  });
  expect(events[5]!.context.styles).toBeUndefined();

  // 5. OpenAI context updates are not dropped after an intervening MCP context change.
  await frame.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", { detail: { globals: { theme: "dark" } } }),
    );
  });
  await postToWidget(page, "ui/notifications/host-context-changed", { theme: "light" });
  await frame.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("openai:set_globals", { detail: { globals: { theme: "dark" } } }),
    );
  });

  await expect
    .poll(() =>
      frame.evaluate(
        () => (window as unknown as { __contextEvents?: unknown[] }).__contextEvents!.length,
      ),
    )
    .toBe(9);
  const themes = await frame.evaluate(() =>
    (window as unknown as { __contextEvents?: { context: BridgeHostContext }[] })
      .__contextEvents!.slice(6)
      .map((entry) => entry.context.theme),
  );

  expect(themes).toEqual(["dark", "light", "dark"]);
});
