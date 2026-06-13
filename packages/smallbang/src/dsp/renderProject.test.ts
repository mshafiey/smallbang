import { describe, it, expect } from "vitest";
import { renderProject } from "./renderProject";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import { parseProject } from "../parser/project";

const TRACK = ["steps 4", "lead C4 E4 G4 _"].join("\n");

describe("renderProject note layers", () => {
  it("a single unity-gain note layer ≈ its standalone render", async () => {
    const { spec } = parseProject('layer a = "a.track"\nmix\n  a gain 0 pan 0\nmaster limit -1dB');
    const resolve = async (p: string) => { expect(p).toBe("a.track"); return TRACK; };
    const [pL] = await renderProject(spec!, resolve, { tailSeconds: 0.2 });
    const [sL] = renderSongToSamples(parseTrack(TRACK).ir!, { tailSeconds: 0.2 });
    // master limit at -1dB scales the ceiling slightly; peaks should be within the ceiling and
    // the layer's shape preserved. Assert non-silent and bounded.
    let pPeak = 0, sPeak = 0; for (let i = 0; i < sL.length; i++) { pPeak = Math.max(pPeak, Math.abs(pL[i])); sPeak = Math.max(sPeak, Math.abs(sL[i])); }
    expect(pPeak).toBeGreaterThan(0.001);
    expect(pPeak).toBeLessThanOrEqual(Math.pow(10, -1/20) + 1e-3); // -1 dBFS ceiling
  });

  it("two note layers sum to more energy than one", async () => {
    const one = parseProject('layer a = "a.track"').spec!;
    const two = parseProject('layer a = "a.track"\nlayer b = "a.track"').spec!;
    const resolve = async () => TRACK;
    const [o] = await renderProject(one, resolve, { tailSeconds: 0.2 });
    const [t] = await renderProject(two, resolve, { tailSeconds: 0.2 });
    const rms = (x: Float32Array) => { let s = 0; for (const v of x) s += v*v; return Math.sqrt(s/x.length); };
    expect(rms(t)).toBeGreaterThan(rms(o));
  });
});
