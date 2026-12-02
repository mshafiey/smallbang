import { describe, it, expect } from "vitest";
import { midiToName, noteNameToMidi } from "./noteName";
import { noteToFreq } from "smallbang-sound-engine"; // sanity: name parses back
describe("midiToName", () => {
  it("60 -> C4, 69 -> A4, 66 -> F#4", () => {
    expect(midiToName(60)).toBe("C4");
    expect(midiToName(69)).toBe("A4");
    expect(midiToName(66)).toBe("F#4");
  });
  it("emits names the engine parser accepts", () => {
    // noteToFreq throws on an invalid name; a finite freq means it parsed.
    expect(Number.isFinite(noteToFreq(midiToName(67)))).toBe(true); // G4
  });
});

describe("noteNameToMidi", () => {
  it("noteNameToMidi maps letter+octave to MIDI (A4=69, C4=60)", () => {
    expect(noteNameToMidi("C", 4)).toBe(60);
    expect(noteNameToMidi("A", 4)).toBe(69);
    expect(noteNameToMidi("A", 3)).toBe(57);
    expect(noteNameToMidi("C#", 4)).toBe(61);
    expect(noteNameToMidi("Eb", 3)).toBe(51); // D#3
  });
});
