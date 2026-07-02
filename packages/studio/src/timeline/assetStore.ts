import { deriveClipAsset } from "./peaks";
import { deriveTrackAsset } from "./notePreview";
import type { AssetEntry } from "./timelineModel";

export interface AssetBridge {
  readProjectFile(rel: string): Promise<string | null>;
  readProjectBytes(rel: string): Promise<Uint8Array | null>;
}
export interface AssetStore {
  get(rel: string, kind: "note" | "clip"): AssetEntry;
  invalidate(rel: string): void;
}

// Lazily loads + caches per-file timeline assets. Entries flip from "loading" to their settled
// state asynchronously; onChange tells the owner to re-derive the model. Never rejects: a failed
// load becomes an "error" entry (RPC failure / oversized file is non-fatal per spec §6).
export function createAssetStore(bridge: AssetBridge, onChange: () => void): AssetStore {
  const cache = new Map<string, AssetEntry>();
  async function load(rel: string, kind: "note" | "clip"): Promise<void> {
    let entry: AssetEntry;
    try {
      if (kind === "clip") {
        const bytes = await bridge.readProjectBytes(rel);
        entry = bytes == null ? { status: "missing" } : { status: "ok", kind: "clip", ...deriveClipAsset(bytes) };
      } else {
        const text = await bridge.readProjectFile(rel);
        if (text == null) entry = { status: "missing" };
        else {
          const asset = deriveTrackAsset(text);
          entry = asset == null ? { status: "error", detail: "track parse error" } : { status: "ok", kind: "note", ...asset };
        }
      }
    } catch (err) {
      entry = { status: "error", detail: err instanceof Error ? err.message : String(err) };
    }
    cache.set(rel, entry);
    onChange();
  }
  return {
    get(rel, kind) {
      const hit = cache.get(rel);
      if (hit) return hit;
      const loading: AssetEntry = { status: "loading" };
      cache.set(rel, loading);
      void load(rel, kind);
      return loading;
    },
    invalidate(rel) { if (cache.delete(rel)) onChange(); },
  };
}
