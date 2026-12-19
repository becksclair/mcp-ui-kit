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

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDisplayMode(value) {
  return value === "inline" || value === "fullscreen" || value === "pip";
}

function normalizeInsets(value) {
  if (!isRecord(value)) return undefined;
  const source = isRecord(value.insets) ? value.insets : value;
  const insets = {};
  for (const side of ["top", "right", "bottom", "left"]) {
    if (typeof source[side] === "number") insets[side] = source[side];
  }

  return Object.keys(insets).length ? insets : undefined;
}

function normalizeStyles(value) {
  if (!isRecord(value)) return undefined;
  const styles = {};
  if (isRecord(value.variables)) {
    const variables = {};
    for (const [key, item] of Object.entries(value.variables)) {
      if (typeof item === "string") variables[key] = item;
    }
    if (Object.keys(variables).length) styles.variables = variables;
  }
  if (isRecord(value.css)) {
    const css = {};
    if (typeof value.css.fonts === "string") css.fonts = value.css.fonts;
    if (Object.keys(css).length) styles.css = css;
  }

  return Object.keys(styles).length ? styles : undefined;
}

function snapshotRecord(source) {
  const raw = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value !== "function") raw[key] = value;
  }

  return raw;
}

function normalizeHostContext(source, mcp, allowEmptyStyles = false) {
  const context = {};
  if (source.theme === "light" || source.theme === "dark") context.theme = source.theme;
  const displayMode = isDisplayMode(source.displayMode)
    ? source.displayMode
    : isDisplayMode(source.view?.mode)
      ? source.view.mode
      : undefined;
  if (displayMode) context.displayMode = displayMode;
  if (Array.isArray(source.availableDisplayModes)) {
    const modes = source.availableDisplayModes.filter(isDisplayMode);
    if (modes.length) context.availableDisplayModes = modes;
  }
  const safeAreaInsets = normalizeInsets(source.safeAreaInsets ?? source.safeArea);
  if (safeAreaInsets) context.safeAreaInsets = safeAreaInsets;
  const styles = normalizeStyles(source.styles);
  if (styles) context.styles = styles;
  const clearedStyles = allowEmptyStyles && "styles" in source && !styles;
  if (!mcp && !Object.keys(context).length && !clearedStyles) return undefined;
  context.raw = mcp ? source : snapshotRecord(source);

  return context;
}

const CONTEXT_KEYS = ["theme", "displayMode", "availableDisplayModes", "safeAreaInsets"];

function mergeStyles(previous, next, rawSource, themeChanged) {
  if (themeChanged || ("styles" in rawSource && !next)) return next;
  if (!next) return previous;

  const rawStyles = isRecord(rawSource.styles) ? rawSource.styles : {};
  const merged = {};
  if (next.variables) merged.variables = { ...next.variables };
  else if (!("variables" in rawStyles) && previous?.variables)
    merged.variables = { ...previous.variables };

  if (next.css) merged.css = { ...previous?.css, ...next.css };
  else if (!("css" in rawStyles) && previous?.css) merged.css = { ...previous.css };

  return Object.keys(merged).length ? merged : undefined;
}

function mergeHostContext(previous, next, rawSource) {
  const themeChanged = Boolean(next.theme && previous?.theme && next.theme !== previous.theme);
  const styles = mergeStyles(previous?.styles, next.styles, rawSource, themeChanged);
  const merged = {};
  for (const key of CONTEXT_KEYS) {
    const value = next[key] ?? previous?.[key];
    if (value !== undefined) merged[key] = value;
  }
  if (styles) merged.styles = styles;
  merged.raw = { ...(previous?.raw ?? {}), ...(next.raw ?? {}) };

  return merged;
}

function normalizeDisplayModeResult(result) {
  return isDisplayMode(result?.mode) ? { mode: result.mode } : {};
}

function resolveTarget(target) {
  if (typeof target === "function") return target();
  if (typeof target === "string") return document.getElementById(target);
  if (target) return target;

  return document.getElementById("root");
}

export function createHostBridge(options) {
  const {
    appInfo,
    timeoutMs,
    sizing,
    toolNamespace,
    syncTheme = false,
    onHostContext,
    onToolInput,
    onToolCancelled,
  } = options;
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
  let lastMcpHeight = 0;
  let lastOpenAIHeight = 0;
  let observeHeight;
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

  function reportElementHeight(target) {
    const height = Math.ceil(target.getBoundingClientRect().height);
    if (!Number.isFinite(height) || height <= 0) return;

    if (typeof window.openai?.notifyIntrinsicHeight === "function" && height !== lastOpenAIHeight) {
      lastOpenAIHeight = height;
      window.openai.notifyIntrinsicHeight(height);
    }

    if (initialized && window.parent !== window && height !== lastMcpHeight) {
      lastMcpHeight = height;
      notify("ui/notifications/size-changed", { height });
    }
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

    if (observeHeight) {
      observeHeight();

      return;
    }

    const target = resolveTarget(sizing.target);
    if (target) reportElementHeight(target);
  }

  function connect(onToolResult) {
    cleanup?.();

    let active = true;
    let receivedToolOutput = false;
    let currentContext;
    let lastContextSignature;
    let observer;
    let observedTarget = null;

    const acceptsMetaOnly = onToolResult.length !== 1;

    function deliver(data, meta) {
      if (!active) return;
      if (onToolResult(data, meta) !== false) receivedToolOutput = true;
    }

    function ensureObserved() {
      if (!active || sizing.mode !== "observe-element") return null;
      const target = resolveTarget(sizing.target);
      if (!target) return null;
      if (target !== observedTarget) {
        observer?.disconnect();
        observedTarget = target;
        if (typeof ResizeObserver === "function") {
          observer = new ResizeObserver(() => {
            if (active && target === observedTarget) reportElementHeight(target);
          });
          observer.observe(target);
        }
      }

      return target;
    }

    const onElementHeight = () => {
      const target = ensureObserved();
      if (target) reportElementHeight(target);
    };

    if (sizing.mode === "observe-element") observeHeight = onElementHeight;

    function emitHostContext(source, mcp) {
      if (!active || !isRecord(source)) return;
      const delta = normalizeHostContext(source, mcp, Boolean(currentContext?.styles));
      if (!delta) return;
      const merged = mergeHostContext(currentContext, delta, source);
      const signature = JSON.stringify({ ...merged, raw: undefined });
      if (!mcp && signature === lastContextSignature) return;
      lastContextSignature = signature;
      currentContext = merged;
      onHostContext?.(merged, delta);
    }

    function nonEmptyRecord(value) {
      return isRecord(value) && Object.keys(value).length > 0 ? value : undefined;
    }

    function onGlobals(event) {
      const globals = event.detail?.globals;
      if (syncTheme) applyTheme(globals?.theme);
      emitHostContext(globals, false);
      if (!active) return;
      if (sizing.mode === "observe-element") {
        lastOpenAIHeight = 0;
        onElementHeight();
      }
      if (globals?.toolInput != null) onToolInput?.(globals.toolInput);
      if (!active || !isRecord(globals)) return;
      if (!("toolOutput" in globals) && !("toolResponseMetadata" in globals)) return;
      const toolOutput = "toolOutput" in globals ? globals.toolOutput : window.openai?.toolOutput;
      const rawMeta =
        "toolResponseMetadata" in globals
          ? globals.toolResponseMetadata
          : window.openai?.toolResponseMetadata;
      const toolResponseMetadata = isRecord(rawMeta) ? rawMeta : undefined;
      if (
        toolOutput != null ||
        (acceptsMetaOnly && nonEmptyRecord(toolResponseMetadata) !== undefined)
      )
        deliver(toolOutput ?? undefined, toolResponseMetadata);
    }

    function onMessage(event) {
      if (event.source !== window.parent || event.data?.jsonrpc !== "2.0") return;

      const { id, result, error, method, params } = event.data;

      if (typeof method === "string") {
        if (method === "ui/notifications/host-context-changed") {
          if (syncTheme) applyTheme(params?.theme);
          const toolName = params?.toolInfo?.tool?.name;
          if (typeof toolName === "string" && toolName) onToolInfo?.(toolName);
          emitHostContext(params, true);
        }
        if (method === "ui/notifications/tool-result") {
          const meta = isRecord(params?._meta) ? params._meta : undefined;

          deliver(params?.structuredContent, meta);
        }
        if (method === "ui/notifications/tool-input") onToolInput?.(params?.arguments ?? params);
        if (method === "ui/notifications/tool-cancelled")
          onToolCancelled?.(typeof params?.reason === "string" ? params.reason : undefined);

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
    if (sizing.mode === "css-variable") {
      window.addEventListener("resize", notifyHeight);
    } else {
      window.addEventListener("load", onElementHeight);
      document.fonts?.ready?.then(
        () => {
          if (active) onElementHeight();
        },
        () => {},
      );
      onElementHeight();
    }
    if (syncTheme) applyTheme(window.openai?.theme);
    window.addEventListener("openai:set_globals", onGlobals);
    window.addEventListener("message", onMessage);

    const openai = window.openai;

    emitHostContext(openai, false);
    if (active && openai?.toolInput != null) onToolInput?.(openai.toolInput);
    const initialToolOutput = openai?.toolOutput;
    const initialToolResponseMetadata = isRecord(openai?.toolResponseMetadata)
      ? openai.toolResponseMetadata
      : undefined;
    if (
      active &&
      (initialToolOutput != null ||
        (acceptsMetaOnly && nonEmptyRecord(initialToolResponseMetadata) !== undefined))
    )
      deliver(initialToolOutput ?? undefined, initialToolResponseMetadata);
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
      }).then(
        (result) => {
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
            lastMcpHeight = 0;
            onElementHeight();
          }

          emitHostContext(host, true);
        },
        () => {
          if (!active) return;
          clearTimeout(initPrefixTimer);
          initPrefixTimer = undefined;
          if (resolvePrefix && !initPrefixTimedOut) {
            cancelToolInfo = undefined;
            resolvePrefix("");
          }
          if (!receivedToolOutput) onToolResult(null);
        },
      );
    }

    const disconnect = () => {
      if (!active) return;
      active = false;
      if (cleanup === disconnect) cleanup = undefined;
      if (sizing.mode === "css-variable") window.removeEventListener("resize", notifyHeight);
      else window.removeEventListener("load", onElementHeight);
      if (observeHeight === onElementHeight) observeHeight = undefined;
      window.removeEventListener("openai:set_globals", onGlobals);
      window.removeEventListener("message", onMessage);
      observer?.disconnect();
      observer = undefined;
      observedTarget = null;
      cancelToolInfo?.();
      for (const entry of waiting.values()) {
        clearTimeout(entry.timer);
        entry.reject(new HostBridgeError("no_host", "Bridge disconnected."));
      }
      waiting.clear();
      initialized = false;
      requestedHeight = 0;
      lastMcpHeight = 0;
      lastOpenAIHeight = 0;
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

  async function sendMessage(text) {
    if (typeof window.openai?.sendFollowUpMessage === "function") {
      await window.openai.sendFollowUpMessage({ prompt: text });

      return;
    }

    const result = await rpc("ui/message", { role: "user", content: [{ type: "text", text }] });

    if (result?.isError === true) throw new HostBridgeError("rpc_error", "Host rejected message.");
  }

  async function requestDisplayMode(mode) {
    if (typeof window.openai?.requestDisplayMode === "function") {
      const result = await window.openai.requestDisplayMode({ mode });

      return normalizeDisplayModeResult(result);
    }

    const result = await rpc("ui/request-display-mode", { mode });

    return normalizeDisplayModeResult(result);
  }

  return { connect, call, open, notifyHeight, sendMessage, requestDisplayMode };
}
