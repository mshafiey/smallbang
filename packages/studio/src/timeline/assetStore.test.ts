import { describe, it, expect, vi } from "vitest";
import { encodeWav } from "smallbang-sound-engine";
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
  it("a stale load that settles after invalidate + reload does not clobber the fresh result", async () => {
    // Manual resolvers so we can control settle order independent of call order.
    const resolvers: Array<(v: Uint8Array | null) => void> = [];
    const onChange = vi.fn();
    const s = createAssetStore({
      readProjectFile: async () => null,
      readProjectBytes: () => new Promise((resolve) => resolvers.push(resolve)),
    }, onChange);

    expect(s.get("v.wav", "clip")).toEqual({ status: "loading" }); // load A in flight
    s.invalidate("v.wav"); // A is now orphaned; cache entry gone
    expect(s.get("v.wav", "clip")).toEqual({ status: "loading" }); // load B in flight
    expect(resolvers).toHaveLength(2);

    // B (fresh) settles first with a distinguishable duration.
    resolvers[1](new Uint8Array(encodeWav(new Float32Array(1600).fill(0.25), 8000)));
    await flush();
    const fresh = s.get("v.wav", "clip");
    expect(fresh).toMatchObject({ status: "ok", kind: "clip" });
    if (fresh.status === "ok" && fresh.kind === "clip") expect(fresh.durationSec).toBeCloseTo(0.2, 5);
    const onChangeCountAfterFresh = onChange.mock.calls.length;

    // A (stale) settles late with different bytes; must be discarded silently.
    resolvers[0](new Uint8Array(encodeWav(new Float32Array(800).fill(0.25), 8000)));
    await flush();
    expect(onChange.mock.calls.length).toBe(onChangeCountAfterFresh); // no extra onChange from the stale settle
    const after = s.get("v.wav", "clip");
    expect(after).toMatchObject({ status: "ok", kind: "clip" });
    if (after.status === "ok" && after.kind === "clip") expect(after.durationSec).toBeCloseTo(0.2, 5);
  });
});
