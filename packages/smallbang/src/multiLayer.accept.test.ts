import { describe, it, expect } from "vitest";
import { parseProject } from "./parser/project";
import { renderProject } from "./dsp/renderProject";
import { encodeWav } from "./engine/wav";

// Acceptance (spec §11): a project with one note layer + one wav clip mixes without clipping,
// and `master limit -1dB` holds the ceiling (peak ≤ 10^(-1/20) + ε). I/O is supplied through an
// injected resolver: the note layer resolves to .track text, the clip to an encoded wav buffer.
describe("multi-layer project acceptance", () => {
  const TRACK = ["steps 4", "lead C4 E4 G4 _"].join("\n");
  const PROJECT = [
    "bpm 120",
    'layer song = "song.track"',
    'layer riser = clip "riser.wav" at 0',
    "mix",
    "  song gain 0 pan -0.3",
    "  riser gain -3dB pan 0.3",
    "master limit -1dB",
  ].join("\n");

  it("a note layer + a wav clip mix without clipping under master limit -1dB", async () => {
    // A hot clip (0.9 DC) so the un-limited sum with the note layer would clip past 1.0.
    const clipWav = encodeWav(new Float32Array(44100).fill(0.9), 44100);
    const resolve = async (path: string) => {
      if (path === "song.track") return TRACK;
      if (path === "riser.wav") return clipWav;
      throw new Error(`unexpected resolve path "${path}"`);
    };

    const { spec, errors } = parseProject(PROJECT);
    expect(errors).toEqual([]);
    const [L, R] = await renderProject(spec!, resolve, { tailSeconds: 0.3 });

    // Non-silent (both layers actually contributed).
    let peakL = 0, peakR = 0;
    for (let i = 0; i < L.length; i++) {
      peakL = Math.max(peakL, Math.abs(L[i]));
      peakR = Math.max(peakR, Math.abs(R[i]));
    }
    expect(peakL).toBeGreaterThan(0.01);
    expect(peakR).toBeGreaterThan(0.01);

    // Master ceiling holds: every sample is within the -1 dBFS ceiling (+ε).
    const ceiling = Math.pow(10, -1 / 20) + 1e-3;
    expect(peakL).toBeLessThanOrEqual(ceiling);
    expect(peakR).toBeLessThanOrEqual(ceiling);
  });
});
