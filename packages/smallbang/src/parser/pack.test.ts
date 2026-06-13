import { describe, it, expect } from "vitest";
import { parsePack } from "./pack";

const PACK = [
  "sample violin",
  "art sustain",
  '  zone A2-G3  v0-63   "vln/A2_p.wav"  root A2  loop 12000 48000',
  '  zone A2-G3  v64-127 "vln/A2_f.wav"  root A2',
  "art pizz key C0",
  '  zone A2-G4  v0-127  "vln/A2_pizz.wav" root A2  rr 2',
  'release "vln/release.wav"',
  "amp adsr 0.02 0.1 0.9 0.3",
].join("\n");

describe("parsePack", () => {
  it("parses articulations, zones, release, amp", () => {
    const { spec, errors } = parsePack(PACK);
    expect(errors).toEqual([]);
    expect(spec!.name).toBe("violin");
    expect(spec!.articulations).toHaveLength(2);
    const sus = spec!.articulations[0];
    expect(sus.name).toBe("sustain");
    expect(sus.zones).toHaveLength(2);
    expect(sus.zones[0]).toMatchObject({ noteLow: 45, noteHigh: 55, velLow: 0, velHigh: 63, file: "vln/A2_p.wav", rootNote: 45, loopStart: 12000, loopEnd: 48000 });
    const pizz = spec!.articulations[1];
    expect(pizz.keyswitch).toBe(12); // C0 = MIDI 12
    expect(pizz.zones[0].roundRobin).toBe(2);
    expect(spec!.releaseFile).toBe("vln/release.wav");
    expect(spec!.amp).toEqual({ attack: 0.02, decay: 0.1, sustain: 0.9, release: 0.3 });
  });

  it("a single zone with no art line makes an implicit default articulation", () => {
    const { spec } = parsePack('sample kick\nzone C1-C5 v0-127 "k.wav" root C3');
    expect(spec!.articulations).toHaveLength(1);
    expect(spec!.articulations[0].zones).toHaveLength(1);
  });

  it("errors on a zone with a bad note range", () => {
    const { errors } = parsePack('sample x\nzone foo v0-127 "k.wav" root C3');
    expect(errors.length).toBeGreaterThan(0);
  });
});

// Slice a SourceSpan back out of the original text (single-line spans only).
function slice(text: string, loc: { line: number; startCol: number; endCol: number }): string {
  return text.split(/\r?\n/)[loc.line - 1].slice(loc.startCol, loc.endCol);
}

describe("parsePack provenance", () => {
  it("under {source:true} stamps loc that slices back to each construct's line", () => {
    const { spec } = parsePack(PACK, { source: true });
    // pack loc -> the `sample violin` line
    expect(slice(PACK, spec!.loc!)).toBe("sample violin");
    const sus = spec!.articulations[0];
    expect(slice(PACK, sus.loc!)).toBe("art sustain");
    // zone loc slices back to its full `zone …` line
    expect(slice(PACK, sus.zones[0].loc!)).toBe(
      'zone A2-G3  v0-63   "vln/A2_p.wav"  root A2  loop 12000 48000',
    );
    // keyswitch loc points at the note token after `key`
    const pizz = spec!.articulations[1];
    expect(slice(PACK, pizz.keyswitchLoc!)).toBe("C0");
  });

  it("without the flag sets no loc anywhere (default path is clean)", () => {
    const { spec } = parsePack(PACK);
    expect(spec!.loc).toBeUndefined();
    for (const art of spec!.articulations) {
      expect(art.loc).toBeUndefined();
      expect(art.keyswitchLoc).toBeUndefined();
      for (const z of art.zones) expect(z.loc).toBeUndefined();
    }
  });
});
