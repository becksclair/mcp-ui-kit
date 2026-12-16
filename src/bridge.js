export class HostBridgeError extends Error {
  /**
   * @param {"timeout" | "unexpected_tool" | "rpc_error" | "no_host"} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = "HostBridgeError";
    this.code = code;
  }
}

const PROTOCOL_VERSION = "2026-01-26";
const GROK_SANDBOX_ORIGIN = "https://mcp-sandbox.grokusercontent.com";
const DEFAULT_PREFERRED_HEIGHT_VAR = "--preferred-height";
const DEFAULT_TOOL_INFO_TIMEOUT_MS = 20_000;
const DEFAULT_INIT_PREFIX_TIMEOUT_MS = 2_000;

function fitGrokFrame() {
  if (window.origin !== GROK_SANDBOX_ORIGIN) return;

  const frame = window.frameElement;

  if (!frame || typeof frame.matches !== "function" || !frame.matches("body > iframe:only-of-type"))
    return;

  // Inline frames leave a gap below the baseline even at 100% height.
  if (getComputedStyle(frame).display === "inline") frame.style.display = "block";
  document.documentElement.dataset.fitFrame = "";
}

function applyTheme(theme) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
}

function resolveTarget(target) {
  if (typeof target === "function") return target();
  if (typeof target === "string") return document.getElementById(target);
  if (target) return target;

  return document.getElementById("root");
}

export function createHostBridge(options) {
  const { appInfo, timeoutMs, sizing, toolNamespace, syncTheme = false } = options;
  const allowedTools = toolNamespace ? new Set(toolNamespace.tools) : null;
  const toolInfoTimeoutMs = toolNamespace?.timeoutMs ?? DEFAULT_TOOL_INFO_TIMEOUT_MS;
  const initPrefixTimeoutMs = Math.min(
    toolNamespace?.initTimeoutMs ?? DEFAULT_INIT_PREFIX_TIMEOUT_MS,
    timeoutMs,
  );
  const heightProperty =
    sizing.mode === "css-variable"
      ? (sizing.property ?? DEFAULT_PREFERRED_HEIGHT_VAR)
      : DEFAULT_PREFERRED_HEIGHT_VAR;

  let sequence = 0;
  let toolPrefix = "";
  let onToolInfo;
  let cancelToolInfo;
  let initPrefixTimer;
  let toolInfoTimer;
  let initialized = false;
  let requestedHeight = 0;
  let cleanup;

  const waiting = new Map();

  function rpc(method, params) {
    if (window.parent === window)
      return Promise.reject(new HostBridgeError("no_host", "No parent host available."));

    const id = ++sequence;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new HostBridgeError("timeout", `Host request timed out: ${method}`));
      }, timeoutMs);

      waiting.set(id, {
        resolve(result) {
          clearTimeout(timer);
          resolve(result);
        },
        reject(error) {
          clearTimeout(timer);
          reject(error);
        },
        timer,
      });

      window.parent.postMessage({ jsonrpc: "2.0", method, id, params }, "*");
    });
  }

  function matchToolPrefix(name) {
    if (!toolNamespace || !allowedTools) return "";
    if (allowedTools.has(name)) return "";
    if (
      toolNamespace.prefix &&
      name.startsWith(toolNamespace.prefix) &&
      allowedTools.has(name.slice(toolNamespace.prefix.length))
    )
      return toolNamespace.prefix;

    return null;
  }

  function notify(method, params) {
    window.parent.postMessage({ jsonrpc: "2.0", method, params }, "*");
  }

  function postElementHeight(target) {
    notify("ui/notifications/size-changed", {
      height: Math.ceil(target.getBoundingClientRect().height),
    });
  }

  function resolveT3Prefix(host, resolve) {
    function finish(value) {
      clearTimeout(toolInfoTimer);
      toolInfoTimer = undefined;
      onToolInfo = undefined;
      cancelToolInfo = undefined;
      resolve(value);
    }

    toolInfoTimer = setTimeout(() => finish(""), toolInfoTimeoutMs);
    onToolInfo = (name) => finish(matchToolPrefix(name));

    const initialName = host?.toolInfo?.tool?.name;
    if (typeof initialName === "string" && initialName) onToolInfo(initialName);
  }

  function notifyHeight() {
    if (sizing.mode === "css-variable") {
      const hasNative = typeof window.openai?.notifyIntrinsicHeight === "function";
      if (!hasNative && !initialized) return;

      const height = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(heightProperty),
      );
      if (!Number.isFinite(height) || height <= 0 || requestedHeight === height) return;

      requestedHeight = height;
      if (hasNative) window.openai.notifyIntrinsicHeight(height);
      else if (window.parent !== window) notify("ui/notifications/size-changed", { height });

      return;
    }

    if (!initialized || window.parent === window) return;

    const target = resolveTarget(sizing.target);
    if (target) postElementHeight(target);
  }

  function connect(onToolResult) {
    cleanup?.();

    let active = true;
    let receivedToolOutput = false;
    let observer;

    function deliver(data) {
      if (!active) return;
      if (onToolResult(data) !== false) receivedToolOutput = true;
    }

    function onGlobals(event) {
      const globals = event.detail?.globals;
      if (syncTheme) applyTheme(globals?.theme);
      if (globals?.toolOutput) deliver(globals.toolOutput);
    }

    function onMessage(event) {
      if (event.source !== window.parent || event.data?.jsonrpc !== "2.0") return;

      const { id, result, error, method, params } = event.data;

      if (typeof method === "string") {
        if (method === "ui/notifications/host-context-changed") {
          if (syncTheme) applyTheme(params?.theme);
          const toolName = params?.toolInfo?.tool?.name;
          if (typeof toolName === "string" && toolName) onToolInfo?.(toolName);
        }
        if (method === "ui/notifications/tool-result") deliver(params?.structuredContent);

        return;
      }

      if (id != null && waiting.has(id)) {
        const entry = waiting.get(id);

        waiting.delete(id);
        if (error !== undefined) {
          const message =
            typeof error?.message === "string" && error.message
              ? error.message
              : "Host rejected request.";

          entry.reject(new HostBridgeError("rpc_error", message));
        } else {
          entry.resolve(result);
        }
      }
    }

    fitGrokFrame();
    if (sizing.mode === "css-variable") window.addEventListener("resize", notifyHeight);
    if (syncTheme) applyTheme(window.openai?.theme);
    window.addEventListener("openai:set_globals", onGlobals);
    window.addEventListener("message", onMessage);

    if (window.openai?.toolOutput) deliver(window.openai.toolOutput);
    if (
      sizing.mode === "css-variable" &&
      typeof window.openai?.notifyIntrinsicHeight === "function"
    )
      notifyHeight();

    if (window.parent !== window) {
      document.documentElement.dataset.embedded = "";

      let resolvePrefix;
      let initPrefixTimedOut = false;

      function createPrefixPromise(start) {
        const promise = new Promise((resolve, reject) => {
          cancelToolInfo = () => {
            clearTimeout(initPrefixTimer);
            initPrefixTimer = undefined;
            clearTimeout(toolInfoTimer);
            toolInfoTimer = undefined;
            onToolInfo = undefined;
            cancelToolInfo = undefined;
            reject(new HostBridgeError("no_host", "Bridge disconnected."));
          };
          start(resolve);
        });

        promise.catch(() => {});

        return promise;
      }

      const initId = sequence + 1;
      if (toolNamespace) {
        toolPrefix = createPrefixPromise((resolve) => {
          resolvePrefix = resolve;
          initPrefixTimer = setTimeout(() => {
            initPrefixTimer = undefined;
            if (!waiting.has(initId)) return;
            initPrefixTimedOut = true;
            cancelToolInfo = undefined;
            resolve("");
          }, initPrefixTimeoutMs);
        });
      }

      void rpc("ui/initialize", {
        appInfo,
        appCapabilities: {},
        protocolVersion: PROTOCOL_VERSION,
      })
        .then((result) => {
          if (!active) return;
          clearTimeout(initPrefixTimer);
          initPrefixTimer = undefined;

          const host = result?.hostContext;
          const t3 = result?.hostInfo?.name === "t3-code";

          if (syncTheme) applyTheme(host?.theme);
          if (resolvePrefix) {
            if (t3) {
              if (initPrefixTimedOut) {
                toolPrefix = createPrefixPromise((resolve) => resolveT3Prefix(host, resolve));
              } else {
                resolveT3Prefix(host, resolvePrefix);
              }
            } else if (!initPrefixTimedOut) {
              cancelToolInfo = undefined;
              resolvePrefix("");
            }
          }
          if (t3 || host?.userAgent === "grok-bot") document.documentElement.dataset.fitFrame = "";

          notify("ui/notifications/initialized", {});

          initialized = true;
          if (sizing.mode === "css-variable") {
            notifyHeight();
          } else {
            const target = resolveTarget(sizing.target);
            if (target) {
              observer = new ResizeObserver(() => postElementHeight(target));
              observer.observe(target);
            }
          }
        })
        .catch(() => {
          if (!active) return;
          clearTimeout(initPrefixTimer);
          initPrefixTimer = undefined;
          if (resolvePrefix && !initPrefixTimedOut) {
            cancelToolInfo = undefined;
            resolvePrefix("");
          }
          if (!receivedToolOutput) onToolResult(null);
        });
    }

    const disconnect = () => {
      if (!active) return;
      active = false;
      if (cleanup === disconnect) cleanup = undefined;
      if (sizing.mode === "css-variable") window.removeEventListener("resize", notifyHeight);
      window.removeEventListener("openai:set_globals", onGlobals);
      window.removeEventListener("message", onMessage);
      observer?.disconnect();
      observer = undefined;
      cancelToolInfo?.();
      for (const entry of waiting.values()) {
        clearTimeout(entry.timer);
        entry.reject(new HostBridgeError("no_host", "Bridge disconnected."));
      }
      waiting.clear();
      initialized = false;
      requestedHeight = 0;
      toolPrefix = "";
    };

    cleanup = disconnect;

    return disconnect;
  }

  async function call(name, args = {}) {
    if (typeof window.openai?.callTool === "function") {
      const result = await window.openai.callTool(name, args);

      return result && typeof result === "object" ? result : {};
    }

    const prefix = await toolPrefix;

    if (prefix === null)
      throw new HostBridgeError("unexpected_tool", "Host advertised an unexpected tool name.");

    const result = await rpc("tools/call", { name: prefix + name, arguments: args });

    return result && typeof result === "object" ? result : {};
  }

  function open(href) {
    if (typeof window.openai?.openExternal === "function") window.openai.openExternal({ href });
    else if (window.parent !== window) void rpc("ui/open-link", { url: href }).catch(() => {});
  }

  return { connect, call, open, notifyHeight };
}
