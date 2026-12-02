import type { Edit } from "../edit/edits";
import type { PackStatus, Placement } from "smallbang-sound-engine";

export type DocKind = "song" | "project";

export interface ProjectBundleLayer {
  index: number;
  name: string;
  layerDocId: string;
  trackText: string;
  gain: number; // dB
  pan: number;  // -1..1
  kind: "note" | "clip";
  placements: Placement[];
}

// A clip layer's .wav bytes (base64) + lane mix params + every placement of the lane, carried to
// the webview so it can bake the clip per placement (decode/resample/place via the shared bakeClip
// helper) at the AudioContext sample rate. The bytes are base64 because the extension->webview
// postMessage boundary does not reliably preserve a Uint8Array (it arrives as a plain object);
// see bytes.ts.
export interface BundleClip {
  index: number;
  name: string;
  layerDocId: string;
  wav: string; // base64-encoded .wav bytes
  gain: number; // dB
  pan: number;  // -1..1
  placements: Placement[];
}

// Extension → webview.
export type InboundMessage =
  | { type: "text"; docId: string; kind: DocKind; text: string }
  | { type: "rpcResult"; reqId: string; result: unknown }
  | { type: "projectBundle"; docId: string; master: number; bpm: number; layers: ProjectBundleLayer[]; clips: BundleClip[]; intent?: "play" | "swap"; seq?: number }
  | { type: "fileChanged"; rel: string }
  | { type: "ai-status"; docId: string; state: "busy" | "ok" | "error"; message: string }
  | { type: "beatbox-status"; docId: string; state: "setup" | "recording" | "analyzing" | "ok" | "error"; message: string }
  | { type: "beatbox-countin"; docId: string; beatMs: number; beats: number };

// Webview → extension.
export type OutboundMessage =
  | { type: "ready" }
  | { type: "edit"; docId: string; edit: Edit }
  | { type: "exportSong"; docId: string }
  | { type: "exportProject"; docId: string }
  | { type: "error"; message: string }
  | { type: "rpc"; reqId: string; method: RpcMethod; payload: unknown }
  | { type: "playProject"; docId: string }
  | { type: "buildProject"; docId: string; seq: number }
  | { type: "ai-prompt"; docId: string; prompt: string }
  | { type: "beatbox-file"; docId: string; sectionIdx: number }
  | { type: "beatbox-record"; docId: string; sectionIdx: number; bars: number };

export type RpcMethod = "readProjectFile" | "pickLayerFile" | "checkPacks" | "readProjectBytes";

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
