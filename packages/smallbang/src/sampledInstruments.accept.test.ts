import { describe, it, expect } from "vitest";
import { renderSongToSamples } from "./dsp/render";
import { parseTrack } from "./parser/parser";
import type { SampledInstrument } from "./ir/types";

// Acceptance tests for Sampled Instruments (spec §11). These exercise the feature end-to-end —
// parse a song that references a pack, supply a decoded SampledInstrument via RenderOptions.packs,
// and assert real rendered audio. Fixtures are minimal hand-built SampledInstruments (no I/O),
// mirroring the helpers in dsp/sampledVoice.test.ts.

// A 2-zone, 2-velocity pack: a soft layer (v0-63) and a loud layer (v64-127), distinct DC levels
// so a rendered buffer reveals WHICH zone fired.
function twoZoneTwoVelPack(): SampledInstrument {
  const soft = new Float32Array(4410).fill(0.2);
  const loud = new Float32Array(4410).fill(0.9);
  return {
    articulations: [{ name: "default", zones: [
      { noteLow: 0, noteHigh: 127, velLow: 0, velHigh: 63, rootNote: 60, takes: [soft] },
      { noteLow: 0, noteHigh: 127, velLow: 64, velHigh: 127, rootNote: 60, takes: [loud] },
    ] }],
    amp: { attack: 0, decay: 0, sustain: 1, release: 0 },
  };
}

// A single-zone, full-range pack at root A4 (69): a real sine so pitch-shift is audible.
function singleZonePack(): SampledInstrument {
  const buf = new Float32Array(8820);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.sin((2 * Math.PI * 440 * i) / 44100) * 0.8;
  return {
    articulations: [{ name: "default", zones: [
      { noteLow: 0, noteHigh: 127, velLow: 0, velHigh: 127, rootNote: 69, takes: [buf] },
    ] }],
    amp: { attack: 0.001, decay: 0, sustain: 1, release: 0.02 },
  };
}

describe("Sampled instruments — acceptance (§11)", () => {
  it("C4@40 and C4@110 play from DIFFERENT velocity zones (different rendered buffers)", () => {
    const lo = parseTrack(["steps 4", 'inst v = sample "p"', "v C4@40 _ _ _"].join("\n")).ir!;
    const hi = parseTrack(["steps 4", 'inst v = sample "p"', "v C4@110 _ _ _"].join("\n")).ir!;
    const [lA] = renderSongToSamples(lo, { tailSeconds: 0.2, packs: { p: twoZoneTwoVelPack() } });
    const [hA] = renderSongToSamples(hi, { tailSeconds: 0.2, packs: { p: twoZoneTwoVelPack() } });

    // The two renders must differ (different zones selected), and the loud zone is much louder.
    expect(Array.from(lA)).not.toEqual(Array.from(hA));
    let pl = 0, ph = 0;
    for (let i = 0; i < 4000; i++) { pl = Math.max(pl, Math.abs(lA[i])); ph = Math.max(ph, Math.abs(hA[i])); }
    expect(pl).toBeGreaterThan(0.01);       // soft zone fired
    expect(ph).toBeGreaterThan(pl * 2);     // loud zone fired (distinct, much louder)
  });

  it("a single-zone instrument works end-to-end (non-silent audio)", () => {
    const ir = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A4 _ _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.3, packs: { vp: singleZonePack() } });
    let peak = 0;
    for (const s of L) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeGreaterThan(0.01);
  });

  it("a note above the zone root is higher-pitched (reads the take faster)", () => {
    const irHi = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A5 _ _ _"].join("\n")).ir!;
    const irLo = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A4 _ _ _"].join("\n")).ir!;
    const [hi] = renderSongToSamples(irHi, { tailSeconds: 0.3, packs: { vp: singleZonePack() } });
    const [lo] = renderSongToSamples(irLo, { tailSeconds: 0.3, packs: { vp: singleZonePack() } });
    const zc = (x: Float32Array) => {
      let c = 0;
      for (let i = 1; i < 4000; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) c++;
      return c;
    };
    expect(zc(hi)).toBeGreaterThan(zc(lo)); // A5 (octave above root A4) has more zero-crossings
  });
});
