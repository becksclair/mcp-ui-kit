import { expect, test, type Frame, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type {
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
    __disconnect?: () => void;
    __hostLog?: { method?: string; id?: number; params?: unknown }[];
    openai?: {
      toolOutput?: unknown;
      theme?: "light" | "dark";
      callTool?: (name: string, args: Record<string, unknown>) => Promise<BridgeToolResult>;
      openExternal?: (arg: { href: string }) => void;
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
      toolInfo?: { tool?: { name?: string } };
    };
    toolResult?: unknown;
    respondInitialize?: boolean;
    respondCalls?: boolean;
    callResponse?: BridgeToolResult;
    initializeError?: { code: number; message: string };
  },
): Promise<Frame> {
  const config = {
    hostInfo: options?.hostInfo,
    hostContext: options?.hostContext,
    toolResult: options?.toolResult,
    respondInitialize: options?.respondInitialize ?? true,
    respondCalls: options?.respondCalls ?? true,
    callResponse: options?.callResponse ?? {
      structuredContent: { ok: true },
      isError: false,
      _meta: { trace: "a" },
      meta: { trace: "b" },
    },
    initializeError: options?.initializeError,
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
      if (method === "ui/notifications/initialized" && cfg.toolResult !== undefined) {
        reply({
          method: "ui/notifications/tool-result",
          params: { structuredContent: cfg.toolResult },
        });
      }
      if (method === "tools/call" && cfg.respondCalls) {
        reply({ id, result: cfg.callResponse });
      }
      if (method === "ui/open-link") {
        reply({ id, result: {} });
      }
    });
  }, config);

  const frame = page.frames()[1]!;

  await frame.waitForFunction(() => Boolean(window.__bridgeKit));

  return frame;
}

type SerializableBridgeOptions = Omit<HostBridgeOptions, "sizing"> & {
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
