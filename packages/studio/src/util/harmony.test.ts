import { describe, it, expect } from "vitest";
import { SCALE_FLAVOURS } from "smallbang-sound-engine";
import { scalePcs, rootPc, inScale, snapToScale, triadFrom } from "./harmony";

const aMinor = { root: "A", flavour: "minor" };
const cMajor = { root: "C", flavour: "major" };
const cPenta = { root: "C", flavour: "penta" };

describe("scalePcs / rootPc", () => {
  it("A minor = the pitch classes of A B C D E F G", () => {
    expect([...scalePcs(aMinor)!].sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(rootPc(aMinor)).toBe(9);
  });
  it("drift guard: every engine flavour yields a pc set of the right size", () => {
    for (const [flavour, intervals] of Object.entries(SCALE_FLAVOURS)) {
      expect(scalePcs({ root: "C", flavour })!.size).toBe(intervals.length);
    }
  });
  it("no scale / unknown flavour -> null", () => {
    expect(scalePcs(undefined)).toBeNull();
    expect(scalePcs({ root: "C", flavour: "wobblegonk" })).toBeNull();
    expect(rootPc(undefined)).toBeNull();
  });
});

describe("inScale", () => {
  it("A minor membership", () => {
    expect(inScale(69, aMinor)).toBe(true);  // A4
    expect(inScale(70, aMinor)).toBe(false); // A#4
    expect(inScale(60, aMinor)).toBe(true);  // C4
  });
  it("no scale -> everything in", () => {
    expect(inScale(61, undefined)).toBe(true);
  });
});

describe("snapToScale", () => {
  it("in-key passes through", () => expect(snapToScale(69, aMinor)).toBe(69));
  it("nearest wins, exact tie breaks DOWNWARD (C#4 in C major -> C4, not D4)", () => {
    expect(snapToScale(61, cMajor)).toBe(60);
  });
  it("nearest can be upward (D#4 in C penta [C D# F G A#] pass-through; C#4 -> ? )", () => {
    // C penta pcs = {0,3,5,7,10}: C#4(61) is 1 below D#? no — 61: down 1 = 60 (in) -> 60
    expect(snapToScale(61, cPenta)).toBe(60);
    // E4(64) in C penta: down1=63 (in) -> 63
    expect(snapToScale(64, cPenta)).toBe(63);
    // B4(71) in C penta: down1=70 (in) -> 70
    expect(snapToScale(71, cPenta)).toBe(70);
    // D4(62) in C penta: down1=61(out), up1=63(in) -> 63 (upward when strictly nearer... both d=1; downward 61 out, so up)
    expect(snapToScale(62, cPenta)).toBe(63);
  });
  it("no scale -> pass-through", () => expect(snapToScale(61, undefined)).toBe(61));
});

describe("triadFrom", () => {
  it("in-key triad = +2/+4 scale steps (C4 in A minor -> C4 E4 G4)", () => {
    expect(triadFrom(60, aMinor)).toEqual([60, 64, 67]);
  });
  it("octave carry (G4 in C major -> G4 B4 D5)", () => {
    expect(triadFrom(67, cMajor)).toEqual([67, 71, 74]);
  });
  it("penta stacks penta tones (C4 in C penta -> C4 F4 G4? walk: 60 -> 63,65 -> 67,70)", () => {
    // steps up from 60 in {0,3,5,7,10}: 63(1) 65(2) 67(3) 70(4) => third=65, fifth=70
    expect(triadFrom(60, cPenta)).toEqual([60, 65, 70]);
  });
  it("no scale -> major triad", () => expect(triadFrom(60, undefined)).toEqual([60, 64, 67]));
  it("out-of-key root -> major triad (A#4 in A minor)", () => {
    expect(triadFrom(70, aMinor)).toEqual([70, 74, 77]);
  });
});
