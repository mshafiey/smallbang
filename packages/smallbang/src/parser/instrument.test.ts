import { describe, it, expect } from "vitest";
import { parseInstrument } from "./instrument";

describe("parseInstrument", () => {
  it("parses the wave and remaps saw to sawtooth", () => {
    const r = parseInstrument("inst lead = saw", 3);
    expect(r.error).toBeUndefined();
    expect(r.name).toBe("lead");
    expect(r.spec!.voice).toBe("synth");
    expect(r.spec!.wave).toBe("sawtooth");
  });

  it("parses params and remaps octave/delay", () => {
    const r = parseInstrument("inst bass = square cutoff 500 resonance 6 octave -1 delay 0.3", 5);
    expect(r.error).toBeUndefined();
    expect(r.spec!.wave).toBe("square");
    expect(r.spec!.cutoff).toBe(500);
    expect(r.spec!.resonance).toBe(6);
    expect(r.spec!.octaveShift).toBe(-1);
    expect(r.spec!.delaySend).toBeCloseTo(0.3);
  });

  it("fills synth defaults for unspecified params", () => {
    const r = parseInstrument("inst lead = sine", 1);
    expect(r.spec!.cutoff).toBe(1500);
    expect(r.spec!.attack).toBe(0.01);
    expect(r.spec!.release).toBe(0.1);
  });

  it("maps tri to triangle", () => {
    expect(parseInstrument("inst p = tri", 1).spec!.wave).toBe("triangle");
  });

  it("errors on an unknown wave", () => {
    const r = parseInstrument("inst x = wobble", 2);
    expect(r.spec).toBeUndefined();
    expect(r.error!.line).toBe(2);
    expect(r.error!.message).toMatch(/wobble/);
  });

  it("errors on an unknown parameter", () => {
    const r = parseInstrument("inst x = saw cutof 100", 4);
    expect(r.error!.message).toMatch(/cutof/);
  });

  it("errors on a non-numeric value", () => {
    const r = parseInstrument("inst x = saw cutoff hi", 4);
    expect(r.error!.message).toMatch(/number/);
  });

  it("errors on a dangling key with no value", () => {
    const r = parseInstrument("inst x = saw cutoff", 4);
    expect(r.error!.message).toMatch(/no value/);
  });

  it("applies a preset by name", () => {
    const r = parseInstrument("inst lead = preset pluck", 3);
    expect(r.error).toBeUndefined();
    expect(r.spec!.wave).toBe("sawtooth");
    expect(r.spec!.cutoff).toBe(2500);
    expect(r.spec!.sustain).toBe(0);
  });

  it("applies overrides on top of a preset", () => {
    const r = parseInstrument("inst lead = preset pluck cutoff 3000", 3);
    expect(r.spec!.cutoff).toBe(3000);
    expect(r.spec!.resonance).toBe(4);
  });

  it("errors on an unknown preset", () => {
    const r = parseInstrument("inst lead = preset nope", 3);
    expect(r.error!.message).toMatch(/nope/);
  });

  it("parses a sample instrument by name", () => {
    const r = parseInstrument("inst kick = sample 808kick", 3);
    expect(r.error).toBeUndefined();
    expect(r.name).toBe("kick");
    expect(r.spec!.voice).toBe("sample");
    expect(r.spec!.sample).toBe("808kick");
  });

  it("applies a delay override to a sample", () => {
    const r = parseInstrument("inst kick = sample 808kick delay 0.2", 3);
    expect(r.spec!.voice).toBe("sample");
    expect(r.spec!.delaySend).toBeCloseTo(0.2);
  });

  it("errors on an unknown sample", () => {
    const r = parseInstrument("inst kick = sample nope", 3);
    expect(r.spec).toBeUndefined();
    expect(r.error!.line).toBe(3);
    expect(r.error!.message).toMatch(/nope/);
  });

  it("parses pan parameter", () => {
    const r = parseInstrument("inst lead = saw pan -0.5", 1);
    expect(r.error).toBeUndefined();
    expect(r.spec!.pan).toBeCloseTo(-0.5);
  });

  it("parses reverb parameter as reverbSend", () => {
    const r = parseInstrument("inst pad = sine reverb 0.4", 1);
    expect(r.error).toBeUndefined();
    expect(r.spec!.reverbSend).toBeCloseTo(0.4);
  });

  it("parses pan and reverb together with other params", () => {
    const r = parseInstrument("inst lead = preset brightlead pan 0.3 reverb 0.2", 1);
    expect(r.error).toBeUndefined();
    expect(r.spec!.pan).toBeCloseTo(0.3);
    expect(r.spec!.reverbSend).toBeCloseTo(0.2);
  });

  it("parses the glide parameter as seconds", () => {
    const r = parseInstrument("inst x = saw glide 0.08", 1);
    expect(r.error).toBeUndefined();
    expect(r.spec!.glide).toBeCloseTo(0.08);
  });

  it("parses phase 5 synth params (unison/detune/wobble/sub/fm/hp/bp/hpf/drive/crush/chorus)", () => {
    const r = parseInstrument(
      "inst x = saw unison 5 detune 18 wobble 4 sub 0.5 fm 0.3 hp 200 bp 600 hpf 120 drive 0.4 crush 8 chorus 0.6",
      1,
    );
    expect(r.error).toBeUndefined();
    expect(r.spec!.unison).toBe(5);
    expect(r.spec!.detune).toBe(18);
    expect(r.spec!.wobble).toBe(4);
    expect(r.spec!.sub).toBeCloseTo(0.5);
    expect(r.spec!.fm).toBeCloseTo(0.3);
    expect(r.spec!.hp).toBe(200);
    expect(r.spec!.bp).toBe(600);
    expect(r.spec!.hpf).toBe(120);
    expect(r.spec!.drive).toBeCloseTo(0.4);
    expect(r.spec!.crush).toBe(8);
    expect(r.spec!.chorus).toBeCloseTo(0.6);
  });

  it("parses the duck parameter (phase 6 sidechain)", () => {
    const r = parseInstrument("inst pad = preset choir duck 0.7", 1);
    expect(r.error).toBeUndefined();
    expect(r.spec!.duck).toBeCloseTo(0.7);
  });

  it("parses phase 5 sample params (reverse/start/speed)", () => {
    const r = parseInstrument("inst k = sample 808kick reverse 1 start 0.25 speed 1.5", 1);
    expect(r.error).toBeUndefined();
    expect(r.spec!.voice).toBe("sample");
    expect(r.spec!.reverse).toBe(1);
    expect(r.spec!.start).toBeCloseTo(0.25);
    expect(r.spec!.speed).toBeCloseTo(1.5);
  });
});

describe("sample pack instrument", () => {
  it('inst x = sample "violin-pack" sets pack, not registry name', () => {
    const r = parseInstrument('inst vln = sample "violin-pack"', 1);
    expect(r.spec).toMatchObject({ voice: "sample", pack: "violin-pack" });
    expect(r.spec!.sample).toBeUndefined();
  });
  it("bare sample name still uses the registry", () => {
    const r = parseInstrument("inst hit = sample 808clap", 1);
    expect(r.spec).toMatchObject({ voice: "sample", sample: "808clap" });
    expect(r.spec!.pack).toBeUndefined();
  });
});
