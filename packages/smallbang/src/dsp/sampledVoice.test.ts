import { describe, it, expect } from "vitest";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import type { SampledInstrument } from "../ir/types";

// A one-zone pack: a 0.2s 440-ish ramp buffer, root A4 (69), covers all notes/vels.
function pack(): SampledInstrument {
  const buf = new Float32Array(8820); for (let i = 0; i < buf.length; i++) buf[i] = Math.sin(2 * Math.PI * 440 * i / 44100) * 0.8;
  return { articulations: [{ name: "default", zones: [{ noteLow: 0, noteHigh: 127, velLow: 0, velHigh: 127, rootNote: 69, takes: [buf] }] }], amp: { attack: 0.001, decay: 0, sustain: 1, release: 0.02 } };
}

describe("single-zone sampled playback", () => {
  it("a sampled instrument note produces non-silent audio", () => {
    const ir = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A4 _ _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.3, packs: { vp: pack() } });
    let peak = 0; for (const s of L) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeGreaterThan(0.01);
  });

  it("a note above the zone root plays back faster (higher pitch)", () => {
    // Rendering A5 (one octave above root A4) should read the take ~2x speed.
    const irHi = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A5 _ _ _"].join("\n")).ir!;
    const irLo = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A4 _ _ _"].join("\n")).ir!;
    const [hi] = renderSongToSamples(irHi, { tailSeconds: 0.3, packs: { vp: pack() } });
    const [lo] = renderSongToSamples(irLo, { tailSeconds: 0.3, packs: { vp: pack() } });
    // crude: count zero-crossings in the first 4000 samples; higher pitch => more crossings
    const zc = (x: Float32Array) => { let c = 0; for (let i = 1; i < 4000; i++) if ((x[i-1] < 0) !== (x[i] < 0)) c++; return c; };
    expect(zc(hi)).toBeGreaterThan(zc(lo));
  });

  it("a synth/registry song renders byte-identically (no pack path)", () => {
    const ir = parseTrack(["steps 4", "lead C4 E4 G4 _"].join("\n")).ir!;
    const a = renderSongToSamples(ir, { tailSeconds: 0.1 });
    const b = renderSongToSamples(ir, { tailSeconds: 0.1 });
    expect(Array.from(a[0])).toEqual(Array.from(b[0]));
  });

  it("a registry sample song is byte-identical with vs without packs supplied (isolation)", () => {
    // 808clap is the built-in registry one-shot; spec.pack is undefined, so the pack path must NOT engage.
    const ir = parseTrack(["steps 4", "inst hit = sample 808clap", "hit x . x ."].join("\n")).ir!;
    const withPacks = renderSongToSamples(ir, { tailSeconds: 0.1, packs: { unused: pack() } });
    const without = renderSongToSamples(ir, { tailSeconds: 0.1 });
    expect(Array.from(withPacks[0])).toEqual(Array.from(without[0]));
  });
});
