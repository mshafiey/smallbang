import { describe, it, expect } from "vitest";
import { getInstrument, resolveInstrument } from "./defaults";
import type { InstrumentSpec } from "../ir/types";

describe("getInstrument", () => {
  it("maps drum names to drum voices", () => {
    expect(getInstrument("kick", "drum").voice).toBe("kick");
    expect(getInstrument("hat", "drum").voice).toBe("hat");
    expect(getInstrument("clap", "drum").voice).toBe("clap");
  });
  it("falls back to clap for unknown drums", () => {
    expect(getInstrument("tom", "drum").voice).toBe("clap");
  });
  it("maps pitched names to synth voices with a waveform", () => {
    expect(getInstrument("bass", "pitched").voice).toBe("synth");
    expect(getInstrument("bass", "pitched").wave).toBe("sawtooth");
    expect(getInstrument("pad", "pitched").wave).toBe("triangle");
  });
  it("falls back to a saw synth for unknown pitched names", () => {
    const spec = getInstrument("arp", "pitched");
    expect(spec.voice).toBe("synth");
    expect(spec.wave).toBe("sawtooth");
  });
});

describe("resolveInstrument", () => {
  it("returns a custom instrument when one is defined for the name", () => {
    const custom: InstrumentSpec = { voice: "synth", wave: "square", cutoff: 700 };
    expect(resolveInstrument("lead", "pitched", { lead: custom })).toBe(custom);
  });
  it("falls back to the default mapping when no custom instrument exists", () => {
    expect(resolveInstrument("kick", "drum", {}).voice).toBe("kick");
    expect(resolveInstrument("bass", "pitched", { lead: { voice: "synth" } }).wave).toBe("sawtooth");
  });
});
