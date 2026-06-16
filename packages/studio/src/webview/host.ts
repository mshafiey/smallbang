import type { Edit } from "../edit/edits";
import type { PackStatus } from "smallbang";

export type DocKind = "song" | "project";

export interface ProjectBundleLayer {
  index: number;
  name: string;
  layerDocId: string;
  trackText: string;
  gain: number; // dB
  pan: number;  // -1..1
  kind: "note" | "clip";
}

// Extension → webview.
export type InboundMessage =
  | { type: "text"; docId: string; kind: DocKind; text: string }
  | { type: "rpcResult"; reqId: string; result: unknown }
  | { type: "projectBundle"; docId: string; master: number; layers: ProjectBundleLayer[] };

// Webview → extension.
export type OutboundMessage =
  | { type: "ready" }
  | { type: "edit"; docId: string; edit: Edit }
  | { type: "exportSong"; docId: string }
  | { type: "exportProject"; docId: string }
  | { type: "error"; message: string }
  | { type: "rpc"; reqId: string; method: RpcMethod; payload: unknown }
  | { type: "playProject"; docId: string };

export type RpcMethod = "readProjectFile" | "pickLayerFile" | "checkPacks";

// The handle a live host exposes to the webview transport plumbing.
export interface StudioHost {
  post(message: OutboundMessage): void;
  onMessage(cb: (message: InboundMessage) => void): void;
}

// Request/response correlation over the one-way post channel.
export interface HostRpc {
  request<T>(method: RpcMethod, payload: unknown): Promise<T>;
  resolve(message: { type: "rpcResult"; reqId: string; result: unknown }): void;
}

export function createHostRpc(post: (m: OutboundMessage) => void): HostRpc {
  let seq = 0;
  const pending = new Map<string, (value: unknown) => void>();
  return {
    request(method, payload) {
      const reqId = `r${++seq}`;
      return new Promise((res) => {
        pending.set(reqId, res as (v: unknown) => void);
        post({ type: "rpc", reqId, method, payload });
      });
    },
    resolve(message) {
      const res = pending.get(message.reqId);
      if (!res) return; // unknown / superseded reqId
      pending.delete(message.reqId);
      res(message.result);
    },
  };
}

// Re-exported helper type so consumers don't reach into smallbang directly.
export type { PackStatus };
