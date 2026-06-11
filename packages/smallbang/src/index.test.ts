import { describe, it, expect } from "vitest";
import {
  parseTrack, resolveSong, buildTimeline, noteToFreq, stepDuration,
  getInstrument, PRESETS, KITS, SAMPLES, LANGUAGE_CATALOG,
} from "./index";

describe("public API (src/index.ts)", () => {
  it("parses, resolves, and sequences through the entry point", async () => {
    const text = "steps 4\n[a x1]\nkick x.x.\n";
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    expect(ir).not.toBeNull();
    expect(buildTimeline(ir!)).toHaveLength(4);
    const resolved = await resolveSong(text, async () => null);
    expect(resolved.ir).not.toBeNull();
  });

  it("exposes catalog data and helpers", () => {
    expect(typeof noteToFreq("A4")).toBe("number");
    expect(stepDuration(120, 16, 4)).toBeCloseTo(0.125, 6);
    expect(getInstrument("kick", "drum").voice).toBe("kick");
    expect(PRESETS.pluck).toBeDefined();
    expect(KITS["808"]).toBeDefined();
    expect(SAMPLES["808kick"]).toBeDefined();
    expect(LANGUAGE_CATALOG.waves).toContain("sawtooth");
  });
});
