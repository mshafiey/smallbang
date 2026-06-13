import { describe, it, expect } from "vitest";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import type { SampledInstrument } from "../ir/types";

// A one-zone pack: a 0.2s 440-ish ramp buffer, root A4 (69), covers all notes/vels.
function pack(): SampledInstrument {
  const buf = new Float32Array(8820); for (let i = 0; i < buf.length; i++) buf[i] = Math.sin(2 * Math.PI * 440 * i / 44100) * 0.8;
  return { articulations: [{ name: "default", zones: [{ noteLow: 0, noteHigh: 127, velLow: 0, velHigh: 127, rootNote: 69, takes: [buf] }] }], amp: { attack: 0.001, decay: 0, sustain: 1, release: 0.02 } };
}

describe("single-zone sampled playback", () => {
  it("a sampled instrument note produces non-silent audio", () => {
    const ir = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A4 _ _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.3, packs: { vp: pack() } });
    let peak = 0; for (const s of L) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeGreaterThan(0.01);
  });

  it("a note above the zone root plays back faster (higher pitch)", () => {
    // Rendering A5 (one octave above root A4) should read the take ~2x speed.
    const irHi = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A5 _ _ _"].join("\n")).ir!;
    const irLo = parseTrack(["steps 4", 'inst vln = sample "vp"', "vln A4 _ _ _"].join("\n")).ir!;
    const [hi] = renderSongToSamples(irHi, { tailSeconds: 0.3, packs: { vp: pack() } });
    const [lo] = renderSongToSamples(irLo, { tailSeconds: 0.3, packs: { vp: pack() } });
    // crude: count zero-crossings in the first 4000 samples; higher pitch => more crossings
    const zc = (x: Float32Array) => { let c = 0; for (let i = 1; i < 4000; i++) if ((x[i-1] < 0) !== (x[i] < 0)) c++; return c; };
    expect(zc(hi)).toBeGreaterThan(zc(lo));
  });

  it("a synth/registry song renders byte-identically (no pack path)", () => {
    const ir = parseTrack(["steps 4", "lead C4 E4 G4 _"].join("\n")).ir!;
    const a = renderSongToSamples(ir, { tailSeconds: 0.1 });
    const b = renderSongToSamples(ir, { tailSeconds: 0.1 });
    expect(Array.from(a[0])).toEqual(Array.from(b[0]));
  });

  it("a registry sample song is byte-identical with vs without packs supplied (isolation)", () => {
    // 808clap is the built-in registry one-shot; spec.pack is undefined, so the pack path must NOT engage.
    const ir = parseTrack(["steps 4", "inst hit = sample 808clap", "hit x . x ."].join("\n")).ir!;
    const withPacks = renderSongToSamples(ir, { tailSeconds: 0.1, packs: { unused: pack() } });
    const without = renderSongToSamples(ir, { tailSeconds: 0.1 });
    expect(Array.from(withPacks[0])).toEqual(Array.from(without[0]));
  });
});

describe("loop sustain region", () => {
  it("loops the sustain region so a long note outlasts the sample length", () => {
    const buf = new Float32Array(4410); for (let i=0;i<buf.length;i++) buf[i]=Math.sin(2*Math.PI*440*i/44100)*0.8;
    const looped: SampledInstrument = { articulations:[{name:"default",zones:[{noteLow:0,noteHigh:127,velLow:0,velHigh:127,rootNote:69,loopStart:1000,loopEnd:3000,takes:[buf]}]}], amp:{attack:0,decay:0,sustain:1,release:0} };
    // a note held for ~1.5s (steps make a long gate via ties) at slow bpm
    const ir = parseTrack(["bpm 60","steps 4", 'inst v = sample "p"', "v A4 _ _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.2, packs: { p: looped } });
    // buffer is 0.1s but the gate is ~1s; with looping there should be non-silent audio well past 0.1s
    let lateEnergy = 0; for (let i = 22050; i < 26050 && i < L.length; i++) lateEnergy = Math.max(lateEnergy, Math.abs(L[i]));
    expect(lateEnergy).toBeGreaterThan(0.01);
  });
});

function twoVelPack(): SampledInstrument {
  const soft = new Float32Array(4410).fill(0.2);   // distinct content per layer
  const loud = new Float32Array(4410).fill(0.9);
  return { articulations: [{ name: "default", zones: [
    { noteLow: 0, noteHigh: 127, velLow: 0, velHigh: 63, rootNote: 69, takes: [soft] },
    { noteLow: 0, noteHigh: 127, velLow: 64, velHigh: 127, rootNote: 69, takes: [loud] },
  ] }], amp: { attack: 0, decay: 0, sustain: 1, release: 0 } };
}

describe("velocity layers + round-robin", () => {
  it("C4@40 and C4@110 fire different velocity-layer zones (acceptance)", () => {
    const lo = parseTrack(["steps 4", 'inst v = sample "p"', "v C4@40 _ _ _"].join("\n")).ir!;
    const hi = parseTrack(["steps 4", 'inst v = sample "p"', "v C4@110 _ _ _"].join("\n")).ir!;
    const [lA] = renderSongToSamples(lo, { tailSeconds: 0.2, packs: { p: twoVelPack() } });
    const [hA] = renderSongToSamples(hi, { tailSeconds: 0.2, packs: { p: twoVelPack() } });
    let pl = 0, ph = 0; for (let i = 0; i < 4000; i++) { pl = Math.max(pl, Math.abs(lA[i])); ph = Math.max(ph, Math.abs(hA[i])); }
    expect(ph).toBeGreaterThan(pl * 2); // loud layer is much louder
  });

  it("plays the release sample after note-off", () => {
    const body = new Float32Array(2205).fill(0.3);
    const rel = new Float32Array(2205).fill(0.6); // distinct release content (2x the body level)
    const inst: SampledInstrument = { articulations:[{name:"default",zones:[{noteLow:0,noteHigh:127,velLow:0,velHigh:127,rootNote:69,takes:[body]}]}], release: rel, amp:{attack:0,decay:0,sustain:1,release:0} };
    const ir = parseTrack(["bpm 120","steps 4", 'inst v = sample "p"', "v A4 . . ."].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.3, packs: { p: inst } });
    // Gate is one step (A4 then rests): step duration at 120bpm/4steps is 0.5s, so note-off lands
    // at sample 22050. The body (0.3 level, 0.05s) ends long before; the release (0.6 level) is
    // scheduled at the gate end. Both are scaled by the note's velocity equally, so the release
    // region must show the DISTINCT release content: ~2x the body's region level.
    const gateEnd = Math.round(0.5 * 44100);
    const peak = (from: number, n: number) => { let m = 0; for (let i = from; i < from + n && i < L.length; i++) m = Math.max(m, Math.abs(L[i])); return m; };
    const bodyMax = peak(0, 2205);             // body region (0.3 source)
    const relMax = peak(gateEnd, 2205);        // release region (0.6 source), at note-off
    expect(bodyMax).toBeGreaterThan(0.01);     // body played
    expect(relMax).toBeGreaterThan(0.1);       // release content present at note-off
    expect(relMax).toBeGreaterThan(bodyMax * 1.5); // and it is the distinct (louder) release sample
  });

  it("round-robin rotates takes across repeated hits", () => {
    const a = new Float32Array(2205).fill(0.3), b = new Float32Array(2205).fill(0.7);
    const rr: SampledInstrument = { articulations: [{ name: "default", zones: [{ noteLow:0,noteHigh:127,velLow:0,velHigh:127,rootNote:69,takes:[a,b] }] }], amp:{attack:0,decay:0,sustain:1,release:0} };
    const ir = parseTrack(["steps 4", 'inst v = sample "p"', "v C4 C4 _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.2, packs: { p: rr } });
    // First hit uses take a (~0.3), the second hit uses take b (~0.7): peak energy in the second
    // step's window must be clearly higher than the first step's. Step duration at the default
    // 120bpm / 4 steps is 0.5s; measure a 1500-sample window at each onset (the pitched-down take
    // sounds ~3700 samples, so the windows do not overlap the gap). Compare the two — they rotate.
    const onset1 = 0, onset2 = Math.round(0.5 * 44100);
    const peak = (from: number) => { let m = 0; for (let i = from; i < from + 1500 && i < L.length; i++) m = Math.max(m, Math.abs(L[i])); return m; };
    const p1 = peak(onset1), p2 = peak(onset2);
    expect(p1).toBeGreaterThan(0.01);        // first hit produced sound (take a)
    expect(p2).toBeGreaterThan(p1 * 1.5);    // second hit is louder ⇒ a different take (b) ⇒ takes rotate
  });

  it("the release tail inherits the instrument pan (hard-left ⇒ L > R)", () => {
    const body = new Float32Array(2205).fill(0.3);
    const rel = new Float32Array(2205).fill(0.6); // distinct, louder release content
    const inst: SampledInstrument = { articulations:[{name:"default",zones:[{noteLow:0,noteHigh:127,velLow:0,velHigh:127,rootNote:69,takes:[body]}]}], release: rel, amp:{attack:0,decay:0,sustain:1,release:0} };
    // Hard-left pan on the sampled instrument; gate is one step then rests so the release fires at note-off.
    const ir = parseTrack(["bpm 120","steps 4", 'inst v = sample "p" pan -1', "v A4 . . ."].join("\n")).ir!;
    const [L, R] = renderSongToSamples(ir, { tailSeconds: 0.3, packs: { p: inst } });
    // Release region begins at the gate end (one step at 120bpm/4 = 0.5s ⇒ sample 22050).
    const gateEnd = Math.round(0.5 * 44100);
    const peak = (buf: Float32Array, from: number, n: number) => { let m = 0; for (let i = from; i < from + n && i < buf.length; i++) m = Math.max(m, Math.abs(buf[i])); return m; };
    const relL = peak(L, gateEnd, 2205);
    const relR = peak(R, gateEnd, 2205);
    expect(relL).toBeGreaterThan(0.1);     // release tail present
    expect(relL).toBeGreaterThan(relR * 5); // and panned hard-left like the body (L ≫ R)
  });

  it("a chord on a pack instrument is one round-robin hit; the next chord rotates take", () => {
    // 2-take zone; distinct take levels so we can tell which take a chord onset used.
    const a = new Float32Array(2205).fill(0.3), b = new Float32Array(2205).fill(0.7);
    const rr: SampledInstrument = { articulations: [{ name: "default", zones: [{ noteLow:0,noteHigh:127,velLow:0,velHigh:127,rootNote:69,takes:[a,b] }] }], amp:{attack:0,decay:0,sustain:1,release:0} };
    // Two chord steps: [C4+E4] then [C4+E4] again. A chord is ONE trigger ⇒ ONE rrIndex shared by
    // both pitches ⇒ ONE counter advance, so the second chord uses the OTHER take (a→b).
    const ir = parseTrack(["steps 4", 'inst v = sample "p"', "v C4+E4 C4+E4 _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.2, packs: { p: rr } });
    // Onsets at 0 and 0.5s (default 120bpm/4steps). Chord = two pitches summed, but both share the
    // same take, so the per-onset level still tracks the take (a≈0.3 vs b≈0.7); compare the two.
    const onset1 = 0, onset2 = Math.round(0.5 * 44100);
    const peak = (from: number) => { let m = 0; for (let i = from; i < from + 1500 && i < L.length; i++) m = Math.max(m, Math.abs(L[i])); return m; };
    const p1 = peak(onset1), p2 = peak(onset2);
    expect(p1).toBeGreaterThan(0.01);     // first chord rendered (take a)
    expect(p2).toBeGreaterThan(p1 * 1.5); // second chord is louder ⇒ a different take (b) ⇒ chord = one rr hit, rotates
  });

  it("a keyswitch note switches articulation for following notes and is itself silent", () => {
    const sus = new Float32Array(2205).fill(0.3), piz = new Float32Array(2205).fill(0.8);
    const inst: SampledInstrument = { articulations: [
      { name:"sustain", zones:[{noteLow:0,noteHigh:127,velLow:0,velHigh:127,rootNote:69,takes:[sus]}] },
      { name:"pizz", keyswitch: 12 /* C0 */, zones:[{noteLow:0,noteHigh:127,velLow:0,velHigh:127,rootNote:69,takes:[piz]}] },
    ], amp:{attack:0,decay:0,sustain:1,release:0} };
    // C0 keyswitch, then A4: A4 should use the pizz layer (~0.8)
    const ir = parseTrack(["steps 4", 'inst v = sample "p"', "v C0 A4 _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.2, packs: { p: inst } });
    // The keyswitch step (step 0) must be silent; the A4 step (step 1) must be loud (pizz ~0.8).
    let s0 = 0; for (let i=0;i<2000;i++) s0 = Math.max(s0, Math.abs(L[i]));
    expect(s0).toBeLessThan(0.05); // keyswitch produced no audio
    // The A4 note (step 1, onset at 0.5s default 120bpm/4steps) must use the pizz layer (~0.8),
    // not the default sustain layer (~0.3). Compare against an identical song WITHOUT the keyswitch,
    // which falls through to the first (sustain) articulation: the keyswitched note is clearly louder.
    const onset1 = Math.round(0.5 * 44100);
    const peak1 = (buf: Float32Array) => { let m = 0; for (let i=onset1;i<onset1+2000 && i<buf.length;i++) m = Math.max(m, Math.abs(buf[i])); return m; };
    const noKs = parseTrack(["steps 4", 'inst v = sample "p"', "v _ A4 _ _"].join("\n")).ir!;
    const [Lsus] = renderSongToSamples(noKs, { tailSeconds: 0.2, packs: { p: inst } });
    expect(peak1(L)).toBeGreaterThan(peak1(Lsus) * 1.5); // pizz layer is much louder than sustain
  });
});
