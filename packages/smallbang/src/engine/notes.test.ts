import { describe, it, expect } from "vitest";
import { noteToMidi, midiToFreq, noteToFreq, makeScale, degreeToMidi, DEFAULT_SCALE, freqToMidi } from "./notes";

describe("note <-> midi <-> freq", () => {
  it("maps note names to MIDI", () => {
    expect(noteToMidi("A4")).toBe(69);
    expect(noteToMidi("C4")).toBe(60);
    expect(noteToMidi("C#4")).toBe(61);
    expect(noteToMidi("Eb2")).toBe(39); // E=4, b->3, (2+1)*12+3
    expect(noteToMidi("a3")).toBe(57);  // case-insensitive
  });
  it("maps MIDI to frequency (A4 = 440)", () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);
  });
  it("keeps noteToFreq working", () => {
    expect(noteToFreq("A4")).toBeCloseTo(440, 6);
  });
});

describe("freqToMidi", () => {
  it("440Hz round-trips to A4 (midi 69)", () => {
    expect(freqToMidi(440)).toBeCloseTo(69, 9);
    expect(midiToFreq(freqToMidi(440))).toBeCloseTo(440, 6);
  });
  it("arbitrary microtonal freq round-trips", () => {
    expect(midiToFreq(freqToMidi(261.6))).toBeCloseTo(261.6, 6);
  });
});

describe("scales & degrees", () => {
  const aMinor = makeScale("A", "minor", 3); // rootMidi 57
  it("maps degrees in A minor", () => {
    expect(degreeToMidi(1, aMinor)).toBe(57);
    expect(degreeToMidi(4, aMinor)).toBe(62);
    expect(degreeToMidi(5, aMinor)).toBe(64);
    expect(degreeToMidi(8, aMinor)).toBe(69); // wraps one octave up
  });
  it("wraps pentatonic (L=5)", () => {
    const cPenta = makeScale("C", "penta", 3); // rootMidi 48
    expect(degreeToMidi(1, cPenta)).toBe(48);
    expect(degreeToMidi(6, cPenta)).toBe(60); // idx 0, +1 octave
  });
  it("defaults to C major at octave 3", () => {
    expect(DEFAULT_SCALE.rootMidi).toBe(48);
    expect(degreeToMidi(3, DEFAULT_SCALE)).toBe(52); // C major 3rd = E3
  });
});
