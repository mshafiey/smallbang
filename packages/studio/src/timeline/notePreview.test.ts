import { describe, it, expect } from "vitest";
import { deriveTrackAsset } from "./notePreview";

describe("deriveTrackAsset", () => {
  it("length in beats = frames × beats/steps; cells mark triggered steps per row", () => {
    const a = deriveTrackAsset("bpm 120\nbeats 4\nsteps 4\nkick x.x.\nsnare .x..")!;
    expect(a.lengthBeats).toBe(4); // 4 frames × 1 beat/step
    expect(a.preview.rows).toEqual(["kick", "snare"]);
    expect(a.preview.cols).toBe(4);
    expect(a.preview.cells).toContainEqual([0, 0]); // kick step 0
    expect(a.preview.cells).toContainEqual([0, 2]);
    expect(a.preview.cells).toContainEqual([1, 1]); // snare step 1
    expect(a.preview.cells).not.toContainEqual([0, 1]);
  });
  it("null on parse errors", () => {
    expect(deriveTrackAsset("not a track ???")).toBeNull();
  });
  it("caps rows at 6 and downsamples columns past 128", () => {
    // 8 rows of 16-step drum grids (no explicit section header → implicit default section).
    // Only the row-cap behavior is under test here: rows.length ≤ 6.
    const rows = Array.from({ length: 8 }, (_, i) => `r${i} ${"x...".repeat(4)}`).join("\n");
    const a = deriveTrackAsset(`bpm 120\nsteps 16\n${rows}`);
    expect(a).not.toBeNull();
    if (a) expect(a.preview.rows.length).toBeLessThanOrEqual(6);
  });
  it("downsamples a >128-frame track: cols ≤ 128 and a trigger maps to floor(frame/stride)", () => {
    const N = 256;
    const stride = Math.max(1, Math.ceil(N / 128)); // = 2
    const frameIdx = 100;
    const pat = Array.from({ length: N }, (_, i) => (i === frameIdx ? "x" : ".")).join("");
    const a = deriveTrackAsset(`bpm 120\nsteps ${N}\nkick ${pat}`)!;
    expect(a).not.toBeNull();
    expect(a.preview.cols).toBeLessThanOrEqual(128);
    expect(a.preview.cells).toContainEqual([0, Math.floor(frameIdx / stride)]); // 100 → col 50
  });
  it("a track with no rows floors lengthBeats at one step and yields an empty preview", () => {
    const a = deriveTrackAsset("bpm 120\nbeats 4\nsteps 4")!;
    expect(a).not.toBeNull();
    expect(a.lengthBeats).toBe(1); // beatsPerStep = 4/4 = 1
    expect(a.preview).toEqual({ rows: [], cols: 0, cells: [] });
  });
});
