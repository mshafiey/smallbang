// packages/studio/src/webview/panelBridge.ts
import type { HostRpc } from "./host";
import type { PackStatus } from "smallbang-sound-engine";
import { base64ToBytes } from "./bytes";

// The shape mountProjectPanel consumes (matches its existing PanelBridge interface).
export interface PanelBridge {
  pickLayerFile(kind: "note" | "clip"): Promise<{ name: string; rel: string } | null>;
  readProjectFile(rel: string): Promise<string | null>;
  readProjectBytes(rel: string): Promise<Uint8Array | null>;
  checkPacks(text: string): Promise<PackStatus[]>;
}

export function panelBridgeFromRpc(rpc: HostRpc): PanelBridge {
  return {
    pickLayerFile: (kind) => rpc.request("pickLayerFile", { kind }),
    readProjectFile: (rel) => rpc.request("readProjectFile", { rel }),
    readProjectBytes: (rel) =>
      rpc.request<string | null>("readProjectBytes", { rel }).then((b64) => (b64 == null ? null : base64ToBytes(b64))),
    checkPacks: (text) => rpc.request("checkPacks", { text }),
  };
}
