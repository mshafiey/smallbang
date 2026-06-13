import { describe, it, expect } from "vitest";
import { midiToName } from "./noteName";
import { noteToFreq } from "smallbang"; // sanity: name parses back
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
