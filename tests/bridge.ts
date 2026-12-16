import {
  createHostBridge,
  HostBridgeError,
  type BridgeAppInfo,
  type BridgeSizing,
  type BridgeTheme,
  type BridgeToolNamespace,
  type BridgeToolResult,
  type HostBridge,
  type HostBridgeErrorCode,
  type HostBridgeOptions,
} from "@heliasar/mcp-ui-kit/bridge";

export type BridgeTypeCheck = [
  BridgeAppInfo,
  BridgeSizing,
  BridgeTheme,
  BridgeToolNamespace,
  BridgeToolResult,
  HostBridge,
  HostBridgeErrorCode,
  HostBridgeOptions,
];

Object.assign(window, { __bridgeKit: { createHostBridge, HostBridgeError } });
