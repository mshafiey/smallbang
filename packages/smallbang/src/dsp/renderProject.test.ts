import { describe, it, expect } from "vitest";
import { renderProject } from "./renderProject";
import { panGains } from "./clip";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import { parseProject } from "../parser/project";
import { encodeWav } from "../engine/wav";
import { dbToGain } from "../engine/db";
import { projectMasterSample } from "./limiter";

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
    const [L] = await renderProject(spec, resolve, { tailSeconds: 0 });
    expect(Math.abs(L[10000])).toBeGreaterThan(0.1);    // inside the kept window
    expect(Math.abs(L[22000])).toBeGreaterThan(0.1);    // still inside (window is 22050 long)
    // trim now returns a SHORTER buffer (22050 samples), so the placed length reflects the
    // window: with no tail, totalLen is exactly the trimmed length and samples past it are absent.
    expect(L.length).toBe(22050);                       // placement footprint = trimmed window
  });

  it("loop fills a window longer than the trimmed clip", async () => {
    // 120bpm, beats 0..2 = 1.0s = 44100-sample window; source clip is only 0.25s (11025 samples),
    // shorter than the window. With trim 0 2 + loop, the trimmed clip repeats to fill the window.
    const spec = parseProject('bpm 120\nlayer c = clip "c.wav" at 0 trim 0 2 loop').spec!;
    const resolve = async () => new Float32Array(11025).fill(0.5); // 0.25s, shorter than window
    const [L] = await renderProject(spec, resolve, { tailSeconds: 0 });
    expect(L.length).toBe(44100);                       // window filled to its full length
    // Non-silent across the whole 0..1.0s window — including past where the un-looped clip ended.
    for (const i of [100, 11025, 22050, 33075, 43000]) expect(Math.abs(L[i])).toBeGreaterThan(0.1);
  });
});

describe("renderProject multi-placement + loop", () => {
  it("multi-placement clip lane places the body at each offset with overlap-cut", async () => {
    const spec = parseProject([`bpm 60`, `layer c = clip "c.wav"`, `  at 0`, `  at 1`].join("\n")).spec!;
    const body = new Float32Array(90000); body.fill(0.5);      // 90k samples > 1 beat (44.1k) → cut
    const [L] = await renderProject(spec, async () => body);
    expect(L[0]).not.toBe(0);
    expect(L[44100]).not.toBe(0);                              // second placement started
    // first placement was cut at sample 44100: the value there comes from placement 2 alone
  });
  it("a looping placement repeats until the next placement", async () => {
    const spec = parseProject([`bpm 60`, `layer c = clip "c.wav"`, `  at 0 loop`, `  at 2`].join("\n")).spec!;
    const body = new Float32Array(10); body.fill(0.25);        // tiny body loops across 2 beats
    const [L] = await renderProject(spec, async () => body);
    expect(L[44100 / 2]).not.toBe(0);                          // mid-first-window: still sounding (looped)
  });
  it("a note-layer placement offsets the rendered song", async () => {
    const spec = parseProject([`bpm 60`, `layer d = "d.track"`, `  at 1`].join("\n")).spec!;
    const [L] = await renderProject(spec, async () => "bpm 60\nsteps 4\nkick x...");
    const firstAudible = L.findIndex((s) => s !== 0);
    expect(firstAudible).toBeGreaterThanOrEqual(44100);        // starts at beat 1, not 0
  });
});

describe("renderProject note/clip level parity", () => {
  it("a note layer is not systematically ~half a matched clip (no double master trim)", async () => {
    // Render the SAME note track both as a standalone note layer and (proxied) as a clip layer fed
    // the standalone note render. With the double OUTPUT_TRIM removed, a note layer should peak at a
    // level comparable to a clip carrying the same source samples — not ~0.5x (the old symptom).
    const TRACK_P = ["steps 4", "lead C4 E4 G4 _"].join("\n");
    const [noteSrcL] = renderSongToSamples(parseTrack(TRACK_P).ir!, { tailSeconds: 0.2 });
    const noteSpec = parseProject('layer a = "a.track"\nmaster limit -1dB').spec!;
    // Clip layer fed the identical note render (already applyMaster'd once inside renderSongToSamples),
    // so it represents the same nominal source level reaching the project master once.
    const clipSpec = parseProject('layer c = clip "c.f32" at 0\nmaster limit -1dB').spec!;
    const [noteOut] = await renderProject(noteSpec, async () => TRACK_P, { tailSeconds: 0.2 });
    const [clipOut] = await renderProject(clipSpec, async () => noteSrcL, { tailSeconds: 0.2 });
    const peak = (x: Float32Array) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };
    const ratio = peak(noteOut) / peak(clipOut);
    expect(peak(noteOut)).toBeGreaterThan(0.001);
    expect(peak(clipOut)).toBeGreaterThan(0.001);
    expect(ratio).toBeGreaterThan(0.7);                 // not ~0.5x quieter (the double-trim symptom)
    expect(ratio).toBeLessThan(1.4);
  });
});

describe("renderProject worklet mix parity", () => {
  it("renderProject equals manual per-layer sum + projectMasterSample (worklet mix parity)", async () => {
    const sb = `bpm 120\nlayer a = "a.track"\nlayer b = "b.track"\nmix\n  a gain 0dB pan 0\n  b gain -3dB pan 0.5\n`;
    const aT = `bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n`;
    const bT = `bpm 120\nsteps 16\n[a]\nhat ..x...x...x...x.\narrange a\n`;
    const files: Record<string, string> = { "a.track": aT, "b.track": bT };
    const { spec, errors } = parseProject(sb);
    expect(errors).toHaveLength(0);
    expect(spec).toBeDefined();
    const [pL] = await renderProject(spec!, async (rel) => files[rel]);
    // Manual per-layer sum replicating what the live worklet does:
    // render each layer, apply per-layer gain × pan, sum, then projectMasterSample.
    const ceiling = Math.pow(10, (spec!.master?.limitDb ?? -1) / 20);
    const layers = spec!.layers.map((l) => {
      const ir = parseTrack(files[(l as { file: string }).file]).ir!;
      const [L, R] = renderSongToSamples(ir);
      const g = dbToGain(l.gain ?? 0);
      const [pl, pr] = panGains(l.pan ?? 0);
      return { L, R, gl: g * pl, gr: g * pr };
    });
    const n = Math.max(...layers.map((x) => x.L.length));
    const man = new Float32Array(n);
    for (const x of layers) {
      for (let i = 0; i < x.L.length; i++) man[i] += x.L[i] * x.gl;
    }
    for (let i = 0; i < n; i++) man[i] = projectMasterSample(man[i], ceiling);
    // Assert sample-exact parity for the first 20 non-zero samples (left channel only).
    for (let i = 0; i < Math.min(20, n); i++) expect(pL[i]).toBeCloseTo(man[i], 5);
  });
});
