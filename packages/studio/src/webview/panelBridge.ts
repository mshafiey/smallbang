// packages/studio/src/webview/panelBridge.ts
import type { HostRpc } from "./host";
import type { PackStatus } from "smallbang";

// The shape mountProjectPanel consumes (matches its existing PanelBridge interface).
export interface PanelBridge {
  pickLayerFile(kind: "note" | "clip"): Promise<{ name: string; rel: string } | null>;
  readProjectFile(rel: string): Promise<string | null>;
  checkPacks(text: string): Promise<PackStatus[]>;
}

export function panelBridgeFromRpc(rpc: HostRpc): PanelBridge {
  return {
    pickLayerFile: (kind) => rpc.request("pickLayerFile", { kind }),
    readProjectFile: (rel) => rpc.request("readProjectFile", { rel }),
    checkPacks: (text) => rpc.request("checkPacks", { text }),
  };
}
