import { describe, it, expect } from "vitest";
import { collectSampleNames } from "./sampleNames";
import type { SongIR } from "../ir/types";

function makeIr(instruments: SongIR["instruments"]): SongIR {
  return { bpm: 120, beats: 4, steps: 4, swing: 0, master: 1, sections: [], arrange: [], instruments };
}

describe("collectSampleNames", () => {
  it("returns the de-duplicated sample names used by instruments", () => {
    const ir = makeIr({
      kick: { voice: "sample", sample: "808kick" },
      hat: { voice: "sample", sample: "808hat" },
      snare: { voice: "sample", sample: "808kick" }, // duplicate name
      lead: { voice: "synth", wave: "sawtooth" },
    });
    expect(collectSampleNames(ir).sort()).toEqual(["808hat", "808kick"]);
  });

  it("returns an empty array when there are no sample instruments", () => {
    const ir = makeIr({ lead: { voice: "synth", wave: "sawtooth" } });
    expect(collectSampleNames(ir)).toEqual([]);
  });
});
