import { describe, it, expect } from "vitest";
import { encodeWav } from "../engine/wav";
import { loadPacks } from "./pack";

const wav = (n: number) => encodeWav(new Float32Array(n).fill(0.5), 44100);
const MANIFEST = 'sample k\nzone C1-C5 v0-127 "k.wav" root C3\namp adsr 0.01 0 1 0.05';

describe("loadPacks", () => {
  it("loads a present pack and marks it ok", async () => {
    const r = await loadPacks(["k"], async () => MANIFEST, async () => wav(100), 44100);
    expect(r.status).toEqual([{ id: "k", ok: true }]);
    expect(r.packs.k.articulations[0].zones[0].takes[0].length).toBe(100);
  });
  it("marks a pack whose manifest is absent as missing (and omits it)", async () => {
    const r = await loadPacks(["k"], async () => null, async () => wav(10), 44100);
    expect(r.packs.k).toBeUndefined();
    expect(r.status).toEqual([{ id: "k", ok: false, reason: "missing" }]);
  });
  it("marks an unparseable manifest as parse-error", async () => {
    const r = await loadPacks(["k"], async () => "not a pack\nzone bogus", async () => wav(10), 44100);
    expect(r.packs.k).toBeUndefined();
    expect(r.status[0]).toMatchObject({ id: "k", ok: false, reason: "parse-error" });
  });
  it("marks a pack whose sample is unreadable as missing-samples", async () => {
    const r = await loadPacks(["k"], async () => MANIFEST, async () => { throw new Error("ENOENT k.wav"); }, 44100);
    expect(r.packs.k).toBeUndefined();
    expect(r.status[0]).toMatchObject({ id: "k", ok: false, reason: "missing-samples" });
  });
  it("handles multiple ids, keeping status in input order", async () => {
    const r = await loadPacks(
      ["good", "gone"],
      async (id) => (id === "good" ? MANIFEST : null),
      async () => wav(20),
      44100,
    );
    expect(Object.keys(r.packs)).toEqual(["good"]);
    expect(r.status.map((s) => [s.id, s.ok])).toEqual([["good", true], ["gone", false]]);
  });
});
