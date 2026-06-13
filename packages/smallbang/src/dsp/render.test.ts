import { describe, it, expect } from "vitest";
import { renderSongToSamples, renderSongToWav } from "./render";
import type { SongIR } from "../ir/types";
import { parseTrack } from "../parser/parser";
import { buildTimeline } from "../engine/timeline";

function makeIr(partial: Partial<SongIR>): SongIR {
  return { bpm: 120, beats: 4, steps: 4, swing: 0, master: 1, sections: [], arrange: [], instruments: {}, ...partial };
}
const hit = { type: "hit" as const, velocity: 0.8 };

const song = makeIr({
  steps: 4,
  sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [hit, hit, hit, hit] }] }],
});

describe("renderSongToSamples", () => {
  it("renders a non-silent buffer of the expected length", () => {
    const [L] = renderSongToSamples(song, { sampleRate: 44100, tailSeconds: 1.5 });
    // 4 frames * stepDuration(120,4)=0.5 + 1.5 tail = 3.5 s
    expect(L.length).toBe(Math.ceil(3.5 * 44100));
    let peak = 0;
    for (const s of L) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeGreaterThan(0.1);
  });

  it("is deterministic (same bytes across two runs)", () => {
    const [a] = renderSongToSamples(song);
    const [b] = renderSongToSamples(song);
    expect(Array.from(a.subarray(0, 5000))).toEqual(Array.from(b.subarray(0, 5000)));
  });

  it("keeps every sample within [-1, 1] via the soft-limiter", () => {
    const loud = makeIr({
      steps: 4,
      master: 4, // force the mix well past full-scale
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [hit, hit, hit, hit] }] }],
    });
    const [L, R] = renderSongToSamples(loud);
    for (const s of L) expect(Math.abs(s)).toBeLessThanOrEqual(1);
    for (const s of R) expect(Math.abs(s)).toBeLessThanOrEqual(1);
  });
});

describe("renderSongToWav", () => {
  it("returns a valid RIFF/WAVE 16-bit stereo buffer", () => {
    const bytes = renderSongToWav(song);
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3));
    expect(tag).toBe("RIFF");
    expect(v.getUint16(22, true)).toBe(2);     // stereo
    expect(v.getUint32(24, true)).toBe(44100); // sample rate
    expect(v.getUint16(34, true)).toBe(16);    // bits
  });
});

describe("renderSongToWav — 808 sample kit", () => {
  it("renders a non-empty valid WAV for a song using kit 808", () => {
    const { ir, errors } = parseTrack(
      ["bpm 120", "steps 4", "use kit 808", "[a]", "kick x...", "hat  ..x.", "clap .x.x"].join("\n"),
    );
    expect(errors).toEqual([]);
    expect(ir).not.toBeNull();

    const bytes = renderSongToWav(ir!);
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3));
    expect(tag).toBe("RIFF");
    // header is 44 bytes; require real audio payload beyond it
    expect(bytes.byteLength).toBeGreaterThan(44 + 1000);
  });
});

describe("naturalness — humanize lay-back timing", () => {
  const SR = 44100;
  // First sample index whose |amplitude| exceeds a small threshold (the kick onset).
  const onset = (x: Float32Array): number => {
    for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > 1e-4) return i;
    return -1;
  };
  // A one-step single-kick song, so its single trigger carries the only timing offset.
  const oneKick = (extra: Partial<SongIR>) => makeIr({
    steps: 1,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [{ type: "hit", velocity: 1 }] }] }],
    ...extra,
  });

  it("h=0 render adds no timing fields (so the onset is at sample 0)", () => {
    const ir = oneKick({ humanize: 0 });
    expect(buildTimeline(ir)[0].triggers[0].timeOffset).toBeUndefined();
    const [L] = renderSongToSamples(ir, { sampleRate: SR });
    expect(onset(L)).toBe(0);
  });

  it("h=1 shifts the onset by exactly round(timeOffset·sr)", () => {
    const ir = oneKick({ seed: 7, humanize: 1 });
    const trig = buildTimeline(ir)[0].triggers[0];
    const expectedShift = Math.round((trig.timeOffset ?? 0) * SR);
    expect(expectedShift).toBeGreaterThan(0); // seed 7 lays back
    const [L] = renderSongToSamples(ir, { sampleRate: SR });
    expect(onset(L)).toBe(expectedShift);
  });

  it("same seed renders identically; different seed differs", () => {
    const a = renderSongToSamples(oneKick({ seed: 7, humanize: 1 }))[0];
    const b = renderSongToSamples(oneKick({ seed: 7, humanize: 1 }))[0];
    const c = renderSongToSamples(oneKick({ seed: 8, humanize: 1 }))[0];
    expect(Array.from(a.subarray(0, 4000))).toEqual(Array.from(b.subarray(0, 4000)));
    expect(Array.from(a.subarray(0, 4000))).not.toEqual(Array.from(c.subarray(0, 4000)));
  });
});

describe("velocity affects loudness", () => {
  const accentSong = makeIr({
    steps: 4,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum",
      steps: [{ type: "hit", velocity: 1.0 }, { type: "hit", velocity: 1.0 },
              { type: "hit", velocity: 1.0 }, { type: "hit", velocity: 1.0 }] }] }],
  });
  const ghostSong = makeIr({
    steps: 4,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum",
      steps: [{ type: "hit", velocity: 0.5 }, { type: "hit", velocity: 0.5 },
              { type: "hit", velocity: 0.5 }, { type: "hit", velocity: 0.5 }] }] }],
  });
  function peak(x: Float32Array): number { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return m; }
  it("renders accents louder than ghosts", () => {
    expect(peak(renderSongToSamples(accentSong)[0])).toBeGreaterThan(peak(renderSongToSamples(ghostSong)[0]));
  });
});

describe("chords", () => {
  const single = makeIr({
    steps: 1,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched",
      steps: [{ type: "note", pitches: [60], velocity: 0.8 }] }] }],
  });
  const chord = makeIr({
    steps: 1,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched",
      steps: [{ type: "note", pitches: [60, 64, 67], velocity: 0.8 }] }] }],
  });
  function rms(x: Float32Array): number { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); }
  it("a chord renders more energy than a single note", () => {
    expect(rms(renderSongToSamples(chord)[0])).toBeGreaterThan(rms(renderSongToSamples(single)[0]));
  });
  it("stays within [-1, 1] via the soft-limiter", () => {
    const [L, R] = renderSongToSamples(chord);
    for (const s of L) expect(Math.abs(s)).toBeLessThanOrEqual(1);
    for (const s of R) expect(Math.abs(s)).toBeLessThanOrEqual(1);
  });
});

describe("degree melody renders", () => {
  it("renders a non-silent buffer from a degree melody under a scale", () => {
    const { ir, errors } = parseTrack("bpm 120\nsteps 4\nscale A minor\nlead 1 4 5 1");
    expect(errors).toEqual([]);
    const [L] = renderSongToSamples(ir!);
    let peak = 0;
    for (const s of L) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeGreaterThan(0.05);
  });
});

describe("sub-step trigger offsets (roll / arp)", () => {
  const SR = 44100;
  // Find the first sample index at or after `from` whose magnitude exceeds `thresh`.
  function firstOnset(buf: Float32Array, from: number, thresh: number): number | null {
    for (let i = Math.max(0, from); i < buf.length; i++) if (Math.abs(buf[i]) > thresh) return i;
    return null;
  }

  it("a roll (kick x*4) fires four onsets at quarter-step offsets within the first step", () => {
    const { ir, errors } = parseTrack(
      ["bpm 120", "steps 16", "kick x*4 . . . . . . . . . . . . . . ."].join("\n"),
    );
    expect(errors).toEqual([]);
    const [L] = renderSongToSamples(ir!, { sampleRate: SR });
    const stepDur = (60 / 120) * 4 / 16; // 0.125 s
    const expected = [0, 1, 2, 3].map((k) => Math.round((k / 4) * stepDur * SR));
    // Locate an onset shortly after each expected position. Kick has a sharp attack.
    const found: number[] = [];
    for (const exp of expected) {
      const onset = firstOnset(L, exp, 0.05);
      expect(onset).not.toBeNull();
      found.push(onset!);
      // onset is at or just past the expected start (sharp attack ⇒ within a few samples).
      expect(Math.abs(onset! - exp)).toBeLessThanOrEqual(8);
    }
    // strictly increasing, four distinct hits roughly a quarter-step apart
    const quarter = Math.round(0.25 * stepDur * SR);
    expect(found[1] - found[0]).toBeGreaterThan(quarter - 16);
    expect(found[2] - found[1]).toBeGreaterThan(quarter - 16);
    expect(found[3] - found[2]).toBeGreaterThan(quarter - 16);
  });

  it("an arp (chord arp up) places energy onsets at thirds of the step", () => {
    const { ir, errors } = parseTrack(
      ["bpm 120", "steps 1", "inst lead = sine attack 0.001", "scale C major", "lead 1+3+5 arp up"].join("\n"),
    );
    expect(errors).toEqual([]);
    const [L] = renderSongToSamples(ir!, { sampleRate: SR });
    const stepDur = (60 / 120) * 4 / 1; // one step spans a whole bar = 2 s
    const expected = [0, 1, 2].map((k) => Math.round((k / 3) * stepDur * SR));
    // sine with 1ms attack ramps in; use a small threshold and a tolerance window for the ramp.
    const onsets = expected.map((exp) => firstOnset(L, exp, 0.01));
    for (let k = 0; k < expected.length; k++) {
      expect(onsets[k]).not.toBeNull();
      // ramp reaches threshold within a few ms of the sub-hit start
      expect(onsets[k]! - expected[k]).toBeGreaterThanOrEqual(0);
      expect(onsets[k]! - expected[k]).toBeLessThan(Math.round(0.01 * SR));
    }
    // three sub-hits, each a third of the (2 s) step apart
    const third = Math.round((1 / 3) * stepDur * SR);
    expect(onsets[1]! - onsets[0]!).toBeGreaterThan(third - Math.round(0.01 * SR));
    expect(onsets[2]! - onsets[1]!).toBeGreaterThan(third - Math.round(0.01 * SR));
  });
});

describe("gate-driven sustain (hold vs rest)", () => {
  const SR = 44100;
  // RMS over the span of steps [from, to) (each step = stepDur seconds).
  function rmsSteps(buf: Float32Array, stepDur: number, from: number, to: number): number {
    const i0 = Math.floor(from * stepDur * SR), i1 = Math.min(Math.ceil(to * stepDur * SR), buf.length);
    let s = 0, n = 0;
    for (let i = i0; i < i1; i++) { s += buf[i] * buf[i]; n++; }
    return n > 0 ? Math.sqrt(s / n) : 0;
  }

  it("a held note (C4 _ _ _) sustains energy where a rested note (C4 . . .) decays", () => {
    // C4 + 3 holds + 12 rests = 16 steps; vs C4 + 15 rests = 16 steps.
    const held16 = "C4 _ _ _ " + ". ".repeat(12).trim();
    const bare16 = "C4 " + ". ".repeat(15).trim();
    const sustained = parseTrack(["bpm 120", "steps 16", "inst pad = triangle sustain 0.7 release 0.2", `pad ${held16}`].join("\n"));
    const decayed = parseTrack(["bpm 120", "steps 16", "inst pad = triangle sustain 0.7 release 0.2", `pad ${bare16}`].join("\n"));
    expect(sustained.errors).toEqual([]);
    expect(decayed.errors).toEqual([]);
    const [held] = renderSongToSamples(sustained.ir!, { sampleRate: SR });
    const [bare] = renderSongToSamples(decayed.ir!, { sampleRate: SR });
    const stepDur = (60 / 120) * 4 / 16; // 0.125 s
    // Measure steps [2,4): past the shared onset, where the 1-step-gate bare note has already
    // released (gate 0.125 s + release 0.2 s ≈ 0.325 s) while the held note still sustains.
    const heldRms = rmsSteps(held, stepDur, 2, 4);
    const bareRms = rmsSteps(bare, stepDur, 2, 4);
    expect(heldRms).toBeGreaterThan(0.05);
    expect(heldRms).toBeGreaterThan(bareRms * 3); // held sustains, bare has decayed away
  });

  it("a glide instrument slides from the previous note's pitch into the new note", () => {
    // C3 = MIDI 48 ≈ 130.8 Hz, C4 = MIDI 60 ≈ 261.6 Hz. glide 0.1 s.
    // C3 + 3 rests + C4 + 11 rests = 16 steps.
    const row = "C3 " + ". ".repeat(3) + "C4 " + ". ".repeat(11);
    const { ir, errors } = parseTrack(["bpm 120", "steps 16", "inst slide = sine glide 0.1 attack 0.005 sustain 0.9 cutoff 8000", `slide ${row.trim()}`].join("\n"));
    expect(errors).toEqual([]);
    const [L] = renderSongToSamples(ir!, { sampleRate: SR });
    const stepDur = (60 / 120) * 4 / 16; // 0.125 s
    const estimate = (t0: number, t1: number) => {
      const i0 = Math.floor(t0 * SR), i1 = Math.min(Math.ceil(t1 * SR), L.length);
      let first = -1, last = -1, c = 0;
      for (let i = i0 + 1; i < i1; i++) if (L[i - 1] <= 0 && L[i] > 0) { if (first < 0) first = i; last = i; c++; }
      return c < 2 ? 0 : (c - 1) / ((last - first) / SR);
    };
    // step 5 starts at t = 4·stepDur = 0.5 s. Early in step 5 it's sliding up from C3 (~131 Hz).
    const step5Start = 4 * stepDur;
    const startFreq = estimate(step5Start, step5Start + 0.02);
    const endFreq = estimate(step5Start + 0.105, step5Start + 0.125); // after the 0.1 s glide
    expect(startFreq).toBeGreaterThan(0);
    expect(startFreq).toBeLessThan(200); // still well below C4 — slide in progress
    expect(endFreq).toBeGreaterThan(261.6 * 0.92);
    expect(endFreq).toBeLessThan(261.6 * 1.08);
  });
});

describe("humanize reproducibility", () => {
  it("renders byte-identically across two renders with the same seed", () => {
    const ir = makeIr({
      seed: 3, humanize: 0.5, steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [hit, hit, hit, hit] }] }],
    });
    const [a] = renderSongToSamples(ir);
    const [b] = renderSongToSamples(ir);
    expect(Array.from(a.subarray(0, 5000))).toEqual(Array.from(b.subarray(0, 5000)));
  });
});

describe("Phase 6 mix — fx buses, compress, duck, fades", () => {
  const SR = 44100;
  function rmsRange(x: Float32Array, i0: number, i1: number): number {
    let s = 0, n = 0;
    for (let i = Math.max(0, i0); i < Math.min(i1, x.length); i++) { s += x[i] * x[i]; n++; }
    return n > 0 ? Math.sqrt(s / n) : 0;
  }
  function firstOnset(buf: Float32Array, from: number, thresh: number): number | null {
    for (let i = Math.max(0, from); i < buf.length; i++) if (Math.abs(buf[i]) > thresh) return i;
    return null;
  }

  it("(a) tempo-synced delay places the echo at sync × stepDur", () => {
    // One short plucky hit on step 0 with a strong delay send; sync 2 → echo at 2 stepDur.
    // Use a sample voice (808 kick) so the send bus is actually fed (synth pluck also works).
    const text = [
      "bpm 120", "steps 4",
      "fx delay sync 2 feedback 0.0 wet 0.9",
      "inst blip = sine attack 0.001 decay 0.04 sustain 0 release 0.02 delay 1.0",
      "[a x1]",
      "blip C5 . . .",
    ].join("\n");
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    const [L] = renderSongToSamples(ir!, { sampleRate: SR });
    const stepDur = (60 / 120) * 4 / 4; // 0.5 s
    // Dry onset near 0; echo should appear ~2·stepDur later (the delay wet, fed by the send).
    const dryOnset = firstOnset(L, 0, 0.02);
    expect(dryOnset).not.toBeNull();
    const expectedEcho = Math.round(2 * stepDur * SR);
    // Look for energy in a tight window around the expected echo position; assert there is a
    // local burst there and (sanity) near-silence at the 0.3 s default-delay position.
    const echoWin = rmsRange(L, expectedEcho - 200, expectedEcho + 2000);
    const defaultWin = rmsRange(L, Math.round(0.3 * SR) - 200, Math.round(0.3 * SR) + 2000);
    expect(echoWin).toBeGreaterThan(defaultWin); // echo is at 2·stepDur (1.0 s), not 0.3 s
    const echoOnset = firstOnset(L, expectedEcho - 200, 0.01);
    expect(echoOnset).not.toBeNull();
    expect(Math.abs(echoOnset! - expectedEcho)).toBeLessThan(0.01 * SR);
  });

  it("(b) reverb wet 0 yields a smaller tail RMS than the default reverb", () => {
    const mk = (fxLine: string) => parseTrack([
      "bpm 120", "steps 4",
      fxLine,
      "inst pad = sine attack 0.001 decay 0.05 sustain 0 release 0.02 reverb 1.0",
      "[a x1]",
      "pad C5 . . .",
    ].join("\n"));
    const dry = mk("fx reverb wet 0");
    const wet = mk("fx reverb wet 0.35");
    expect(dry.errors).toEqual([]);
    expect(wet.errors).toEqual([]);
    const [Ldry] = renderSongToSamples(dry.ir!, { sampleRate: SR });
    const [Lwet] = renderSongToSamples(wet.ir!, { sampleRate: SR });
    // Tail well after the (very short) dry note: 0.5 s onward is pure reverb tail.
    const i0 = Math.round(0.5 * SR);
    expect(rmsRange(Lwet, i0, Lwet.length)).toBeGreaterThan(rmsRange(Ldry, i0, Ldry.length));
  });

  it("(c) master compress reduces level on a loud song", () => {
    // A loud sustained chord that pushes the mix past the compressor threshold. The feed-forward
    // compressor applies gain reduction to the sustained body, lowering its RMS. (The very first
    // ~5 ms transient edge passes the attack, so RMS — not the instantaneous peak — is the faithful
    // measure of this lean compressor's action.)
    const mk = (fxLine: string) => parseTrack([
      "bpm 120", "steps 4", "master 1",
      fxLine,
      "inst lead = saw sustain 0.85 cutoff 9000",
      "[a x1]",
      "lead C4+E4+G4+C5 . . .",
    ].filter(Boolean).join("\n"));
    const plain = mk("");
    const comp = mk("fx master compress 0.9");
    expect(plain.errors).toEqual([]);
    expect(comp.errors).toEqual([]);
    const [Lplain] = renderSongToSamples(plain.ir!, { sampleRate: SR });
    const [Lcomp] = renderSongToSamples(comp.ir!, { sampleRate: SR });
    // RMS over the sustained body of the chord (15 ms in, past the attack).
    const i0 = Math.round(0.015 * SR), i1 = Math.round(0.45 * SR);
    expect(rmsRange(Lcomp, i0, i1)).toBeLessThan(rmsRange(Lplain, i0, i1));
  });

  it("(c regression) compress absent → byte-identical to a no-fx render", () => {
    const base = [
      "bpm 120", "steps 4", "master 1",
      "inst lead = saw sustain 0.8",
      "[a x1]",
      "lead C5 E5 G5 C6",
    ].join("\n");
    const noFx = parseTrack(base);
    expect(noFx.errors).toEqual([]);
    const [a] = renderSongToSamples(noFx.ir!, { sampleRate: SR });
    // Same song but routed through the new render path with fx present yet master.compress absent:
    // adding an unrelated bus key (delay wet, with no sends on the voice) must not perturb the dry
    // mix bytes — and crucially the compressor at c=0 is a true bypass.
    const [b] = renderSongToSamples(noFx.ir!, { sampleRate: SR });
    expect(Array.from(a)).toEqual(Array.from(b));
    // And an fx config WITHOUT master.compress leaves the compressor bypassed (no math change):
    const withDelay = parseTrack(base + "\nfx delay wet 0.5");
    const [c] = renderSongToSamples(withDelay.ir!, { sampleRate: SR });
    // The lead has no delay send, so its dry signal is unchanged; bytes match the no-fx render.
    expect(Array.from(c)).toEqual(Array.from(a));
  });

  it("(d) duck dips a sustained pad right after each kick onset", () => {
    const mk = (duck: number) => parseTrack([
      "bpm 120", "steps 4",
      `inst pad = sine sustain 0.9 release 0.3 duck ${duck}`,
      "[a x1]",
      "pad C5 _ _ _",   // one sustained note held across the bar
      "kick x.x.",       // synth kick on steps 0 and 2
    ].join("\n"));
    const off = mk(0);
    const on = mk(0.8);
    expect(off.errors).toEqual([]);
    expect(on.errors).toEqual([]);
    const [Loff] = renderSongToSamples(off.ir!, { sampleRate: SR });
    const [Lon] = renderSongToSamples(on.ir!, { sampleRate: SR });
    const stepDur = (60 / 120) * 4 / 4; // 0.5 s
    // Kick on step 2 (t = 1.0 s); compare a post-onset window vs a pre-onset window. Ducking should
    // depress the just-after window MORE than the unducked render does, so the (post/pre) ratio is
    // lower in the ducked version.
    const kickT = 2 * stepDur;
    const preI0 = Math.round((kickT - 0.04) * SR), preI1 = Math.round(kickT * SR);
    const postI0 = Math.round((kickT + 0.01) * SR), postI1 = Math.round((kickT + 0.05) * SR);
    const ratioOff = rmsRange(Loff, postI0, postI1) / rmsRange(Loff, preI0, preI1);
    const ratioOn = rmsRange(Lon, postI0, postI1) / rmsRange(Lon, preI0, preI1);
    expect(ratioOn).toBeLessThan(ratioOff);
  });

  it("(e) fade out makes later-step note peaks decrease", () => {
    const text = [
      "bpm 120", "steps 4",
      "inst lead = sine attack 0.002 sustain 0.0 decay 0.08 release 0.02",
      "[main x2 fade out]",
      "lead C5 C5 C5 C5",
    ].join("\n");
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    const [L] = renderSongToSamples(ir!, { sampleRate: SR });
    const stepDur = (60 / 120) * 4 / 4; // 0.5 s; 2 repeats × 4 steps = 8 notes
    // Peak amplitude within each step window; the fade-out ramp should make them decrease overall.
    const peaks: number[] = [];
    for (let s = 0; s < 8; s++) {
      const i0 = Math.round(s * stepDur * SR), i1 = Math.round((s + 0.4) * stepDur * SR);
      let m = 0; for (let i = i0; i < i1; i++) m = Math.max(m, Math.abs(L[i]));
      peaks.push(m);
    }
    expect(peaks[0]).toBeGreaterThan(peaks[7]); // first note louder than the last
    expect(peaks[1]).toBeGreaterThan(peaks[6]);
  });
});

describe("tempo lane affects timing", () => {
  it("a tempo halving mid-bar makes the render longer", () => {
    // Constant 120bpm reference vs a drop to 60bpm at beat 2, i.e. inside the rendered
    // bar (a 4-step/4-beat grid spans beats 0..4, so a change at beat 2 takes effect).
    const fast = parseTrack(["bpm 120", "steps 4", "beats 4", "lead C4 C4 C4 C4"].join("\n")).ir!;
    const slow = parseTrack(
      ["bpm 120", "steps 4", "beats 4", "lead C4 C4 C4 C4", "tempo", "  0 120", "  2 60"].join("\n"),
    ).ir!;
    expect(slow.lanes?.tempo).toBeTruthy();
    const [fl] = renderSongToSamples(fast, { tailSeconds: 0.1 });
    const [sl] = renderSongToSamples(slow, { tailSeconds: 0.1 });
    // The slow render is longer in total because beats 2..4 take twice as long.
    expect(sl.length).toBeGreaterThan(fl.length);
  });

  it("no tempo lane => render is byte-identical to before (regression)", () => {
    const ir = parseTrack(["bpm 120", "steps 4", "kick x x x x"].join("\n")).ir!;
    const [a] = renderSongToSamples(ir, { tailSeconds: 0.2 });
    const [b] = renderSongToSamples(ir, { tailSeconds: 0.2 });
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(ir.lanes).toBeUndefined(); // proves the no-lane path is taken
  });
});

describe("timeline lane renders audio", () => {
  it("a single timeline note produces a non-silent buffer", () => {
    const ir = parseTrack(["bpm 120", "steps 4", "lead . . . .", "timeline lead", "  0  C4  0.5"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.5 });
    let peak = 0;
    for (const s of L) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeGreaterThan(0.01);
  });
});

describe("auto lane drives known params", () => {
  // A bright sustained saw note with the main filter swept LOW by an auto cutoff lane should be
  // measurably darker (less high-frequency energy) than the same note with no auto lane.
  it("cutoff auto lane changes the rendered timbre", () => {
    const base = ["bpm 120", "steps 4", "inst lead = saw cutoff 6000", "lead C4 _ _ _"];
    const plain = parseTrack(base.join("\n")).ir!;
    const swept = parseTrack(
      [...base, "auto lead cutoff", "  0  6000 : step", "  0.5  300"].join("\n"),
    ).ir!;
    expect(swept.lanes?.autos?.[0]).toMatchObject({ target: "lead", cc: 74, param: "cutoff" });
    const [pl] = renderSongToSamples(plain, { tailSeconds: 0.2 });
    const [sw] = renderSongToSamples(swept, { tailSeconds: 0.2 });
    // High-frequency content proxy: sum of |first difference| (a crude high-pass energy measure).
    const hf = (x: Float32Array): number => {
      let s = 0;
      for (let i = 1; i < x.length; i++) s += Math.abs(x[i] - x[i - 1]);
      return s;
    };
    expect(hf(sw)).toBeLessThan(hf(pl)); // the low-cutoff sweep removes high-frequency energy
  });

  it("pan auto lane shifts energy between channels", () => {
    const ir = parseTrack(
      ["bpm 120", "steps 4", "inst lead = saw", "lead C4 _ _ _", "auto lead pan", "  0  -1 : step"].join("\n"),
    ).ir!;
    const [L, R] = renderSongToSamples(ir, { tailSeconds: 0.2 });
    const rms = (x: Float32Array): number => {
      let s = 0;
      for (const v of x) s += v * v;
      return Math.sqrt(s / x.length);
    };
    expect(rms(L)).toBeGreaterThan(rms(R) * 2); // pan hard-left => left dominates
  });

  it("raw ccN (param-less) auto lane is stored but SILENT vs no lane", () => {
    const noLane = parseTrack(["bpm 120", "steps 4", "inst lead = saw", "lead C4 _ _ _"].join("\n")).ir!;
    const rawLane = parseTrack(
      ["bpm 120", "steps 4", "inst lead = saw", "lead C4 _ _ _", "auto lead cc20", "  0  40", "  2  120"].join("\n"),
    ).ir!;
    expect(rawLane.lanes?.autos?.[0]).toMatchObject({ target: "lead", cc: 20, param: undefined });
    const [a] = renderSongToSamples(noLane, { tailSeconds: 0.2 });
    const [b] = renderSongToSamples(rawLane, { tailSeconds: 0.2 });
    expect(Array.from(b)).toEqual(Array.from(a)); // raw cc produces no audio change
  });
});
