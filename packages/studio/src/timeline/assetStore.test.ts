import { describe, it, expect, vi } from "vitest";
import { encodeWav } from "smallbang";
import { createAssetStore } from "./assetStore";

const wavBytes = new Uint8Array(encodeWav(new Float32Array(800).fill(0.25), 8000));
const flush = () => new Promise((r) => setTimeout(r, 0));

function store(overrides: Partial<{ text: string | null; bytes: Uint8Array | null }> = {}) {
  const onChange = vi.fn();
  const s = createAssetStore({
    readProjectFile: async () => overrides.text === undefined ? "bpm 120\nsteps 4\nkick x..." : overrides.text,
    readProjectBytes: async () => overrides.bytes === undefined ? wavBytes : overrides.bytes,
  }, onChange);
  return { s, onChange };
}

describe("createAssetStore", () => {
  it("first get returns loading, then resolves to a clip asset and fires onChange", async () => {
    const { s, onChange } = store();
    expect(s.get("v.wav", "clip")).toEqual({ status: "loading" });
    await flush();
    expect(onChange).toHaveBeenCalled();
    const a = s.get("v.wav", "clip");
    expect(a).toMatchObject({ status: "ok", kind: "clip" });
    if (a.status === "ok" && a.kind === "clip") expect(a.durationSec).toBeCloseTo(0.1, 5);
  });
  it("note assets parse the track", async () => {
    const { s } = store();
    s.get("d.track", "note");
    await flush();
    expect(s.get("d.track", "note")).toMatchObject({ status: "ok", kind: "note", lengthBeats: 4 });
  });
  it("null bridge results → missing; decode/parse failures → error", async () => {
    const { s } = store({ bytes: null, text: null });
    s.get("v.wav", "clip"); s.get("d.track", "note");
    await flush();
    expect(s.get("v.wav", "clip")).toEqual({ status: "missing" });
    expect(s.get("d.track", "note")).toEqual({ status: "missing" });
    const bad = store({ bytes: new Uint8Array([1, 2, 3]), text: "not a track ???" });
    bad.s.get("v.wav", "clip"); bad.s.get("d.track", "note");
    await flush();
    expect(bad.s.get("v.wav", "clip").status).toBe("error");
    expect(bad.s.get("d.track", "note").status).toBe("error");
  });
  it("get is cached (one bridge call); invalidate drops + refires", async () => {
    const reads = vi.fn(async () => wavBytes);
    const onChange = vi.fn();
    const s = createAssetStore({ readProjectFile: async () => null, readProjectBytes: reads }, onChange);
    s.get("v.wav", "clip"); await flush();
    s.get("v.wav", "clip"); s.get("v.wav", "clip");
    expect(reads).toHaveBeenCalledTimes(1);
    s.invalidate("v.wav");
    expect(onChange).toHaveBeenCalledTimes(2); // load settle + invalidate
    s.get("v.wav", "clip"); await flush();
    expect(reads).toHaveBeenCalledTimes(2);
  });
  it("invalidate of an unknown rel is a no-op (no onChange)", () => {
    const { s, onChange } = store();
    s.invalidate("nope.wav");
    expect(onChange).not.toHaveBeenCalled();
  });
});
