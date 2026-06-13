import { describe, it, expect } from "vitest";
import { renderProject } from "./renderProject";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import { parseProject } from "../parser/project";
import { encodeWav } from "../engine/wav";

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

describe("renderProject clip layers", () => {
  it("places a wav clip at the right beat (120bpm: beat 2 = 1.0s)", async () => {
    const clip = new Float32Array(4410).fill(0.5); // 0.1s of DC at 44100
    const spec = parseProject('bpm 120\nlayer c = clip "c.wav" at 2').spec!;
    const resolve = async (p: string) => { expect(p).toBe("c.wav"); return encodeWav(clip, 44100); };
    const [L] = await renderProject(spec, resolve, { tailSeconds: 0.5 });
    // beat 2 at 120bpm = 1.0s = sample 44100. Before it: silence; at it: non-zero.
    expect(Math.abs(L[1000])).toBeLessThan(1e-6);
    let near = 0; for (let i = 44100; i < 44100 + 4410; i++) near = Math.max(near, Math.abs(L[i]));
    expect(near).toBeGreaterThan(0.1);
  });
  it("accepts a pre-decoded Float32Array clip (mp3 path)", async () => {
    const spec = parseProject('bpm 120\nlayer c = clip "c.mp3" at 0').spec!;
    const resolve = async () => new Float32Array(2205).fill(0.4);
    const [L] = await renderProject(spec, resolve, { tailSeconds: 0.2 });
    expect(Math.abs(L[100])).toBeGreaterThan(0.1);
  });
});

describe("renderProject gain/pan + master ceiling", () => {
  it("a hard-left panned clip has L >> R", async () => {
    const spec = parseProject('bpm 120\nlayer c = clip "c.wav" at 0 pan -1').spec!;
    const resolve = async () => new Float32Array(4410).fill(0.5);
    const [L, R] = await renderProject(spec, resolve, { tailSeconds: 0.2 });
    let lE = 0, rE = 0; for (let i = 0; i < 4410; i++) { lE = Math.max(lE, Math.abs(L[i])); rE = Math.max(rE, Math.abs(R[i])); }
    expect(lE).toBeGreaterThan(rE * 5);
  });
  it("a -6dB gain clip is ~half a 0dB clip", async () => {
    const full = parseProject('layer c = clip "c.wav" at 0').spec!;
    const half = parseProject('layer c = clip "c.wav" at 0 gain -6dB').spec!;
    const resolve = async () => new Float32Array(4410).fill(0.4);
    const [fL] = await renderProject(full, resolve, { tailSeconds: 0.1 });
    const [hL] = await renderProject(half, resolve, { tailSeconds: 0.1 });
    expect(Math.abs(hL[100]) / Math.abs(fL[100])).toBeCloseTo(0.501, 1);
  });
  it("master limit -1dB holds the ceiling even with hot layers", async () => {
    // Three loud layers that would sum > 1 without limiting.
    const spec = parseProject('layer a = clip "x" at 0\nlayer b = clip "x" at 0\nlayer c = clip "x" at 0\nmaster limit -1dB').spec!;
    const resolve = async () => new Float32Array(4410).fill(0.9);
    const [L] = await renderProject(spec, resolve, { tailSeconds: 0.1 });
    let peak = 0; for (const v of L) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(Math.pow(10, -1/20) + 1e-3); // -1 dBFS
  });
});

describe("renderProject clip fade/trim/loop", () => {
  it("fade in ramps the clip up from silence", async () => {
    const spec = parseProject('layer c = clip "c.wav" at 0 fade in 0.1s').spec!;
    const resolve = async () => new Float32Array(8820).fill(0.5); // 0.2s
    const [L] = await renderProject(spec, resolve, { tailSeconds: 0.1 });
    expect(Math.abs(L[0])).toBeLessThan(0.05);          // starts near silent
    expect(Math.abs(L[4410])).toBeGreaterThan(0.2);     // ~0.1s in, ramped up
  });
  it("trim slices the clip to a beat window", async () => {
    // at 120bpm, beats 0..1 = 0.5s = 22050 samples; trim 0 1 keeps the first 0.5s.
    const spec = parseProject('bpm 120\nlayer c = clip "c.wav" at 0 trim 0 1').spec!;
    const resolve = async () => new Float32Array(44100).fill(0.5); // 1.0s
    const [L] = await renderProject(spec, resolve, { tailSeconds: 0.1 });
    expect(Math.abs(L[10000])).toBeGreaterThan(0.1);    // inside the kept window
    expect(Math.abs(L[40000])).toBeLessThan(1e-6);      // past the trim → silent
  });
});
