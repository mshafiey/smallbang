import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser";
import { noteToMidi } from "../engine/notes";

const SAMPLE = `# a tiny song
bpm    130
steps  16
swing  0.06
master 0.92

[intro x4]
kick  x...x...x...x...
hat   ..x...x...x...x.

[drop x8]
kick  x...x...x...x...
bass  A1 . A1 . C2 . C2 . G1 . G1 . A1 . A1 .

arrange intro drop drop
`;

describe("parseTrack (Phase 2)", () => {
  it("reads header values", () => {
    const { ir, errors } = parseTrack(SAMPLE);
    expect(errors).toEqual([]);
    expect(ir!.bpm).toBe(130);
    expect(ir!.steps).toBe(16);
    expect(ir!.swing).toBeCloseTo(0.06);
    expect(ir!.master).toBeCloseTo(0.92);
  });

  it("parses all sections in file order", () => {
    const { ir } = parseTrack(SAMPLE);
    expect(ir!.sections.map((s) => s.name)).toEqual(["intro", "drop"]);
    expect(ir!.sections[0].repeat).toBe(4);
    expect(ir!.sections[1].repeat).toBe(8);
    expect(ir!.sections[1].tracks.map((t) => t.name)).toEqual(["kick", "bass"]);
  });

  it("parses the arrange line into section names", () => {
    const { ir } = parseTrack(SAMPLE);
    expect(ir!.arrange).toEqual(["intro", "drop", "drop"]);
  });

  it("defaults arrange to empty when absent", () => {
    const { ir } = parseTrack("steps 4\n[a x1]\nkick x.x.\n");
    expect(ir!.arrange).toEqual([]);
  });

  it("wraps headerless rows in a default 'main' section", () => {
    const { ir } = parseTrack("bpm 120\nsteps 4\nkick x.x.\n");
    expect(ir!.sections[0].name).toBe("main");
    expect(ir!.sections[0].tracks[0].name).toBe("kick");
  });

  it("errors on a duplicate section name", () => {
    const text = "steps 4\n[a x1]\nkick x.x.\n[a x1]\nhat x.x.\n";
    const { ir, errors } = parseTrack(text);
    expect(ir).toBeNull();
    const dup = errors.find((e) => /Duplicate section/.test(e.message));
    expect(dup).toBeDefined();
    expect(dup!.line).toBe(4);
  });

  it("reports a bad row with its line number", () => {
    const { ir, errors } = parseTrack("steps 4\n[a x1]\nkick x.x\n");
    expect(ir).toBeNull();
    expect(errors[0].line).toBe(3);
  });

  it("errors on an indented line that is not part of a block", () => {
    const r = parseTrack("bpm 120\n  kick x x x x");
    expect(r.errors.length).toBeGreaterThan(0);
  });

});

describe("parseTrack (Phase 3a — inst)", () => {
  it("collects inst definitions into ir.instruments", () => {
    const text = "steps 4\ninst lead = saw cutoff 900\n[a x1]\nlead A1 . A1 .\n";
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    expect(ir!.instruments.lead.wave).toBe("sawtooth");
    expect(ir!.instruments.lead.cutoff).toBe(900);
  });

  it("does not treat an inst line as a track row", () => {
    const text = "steps 4\ninst lead = saw\n[a x1]\nlead A1 . A1 .\n";
    const { ir } = parseTrack(text);
    expect(ir!.sections[0].tracks.map((t) => t.name)).toEqual(["lead"]);
  });

  it("errors on a duplicate instrument name", () => {
    const text = "steps 4\ninst lead = saw\ninst lead = sine\n[a x1]\nlead A1 . A1 .\n";
    const { ir, errors } = parseTrack(text);
    expect(ir).toBeNull();
    expect(errors.some((e) => /Duplicate instrument/.test(e.message))).toBe(true);
  });

  it("defaults instruments to empty when none are defined", () => {
    const { ir } = parseTrack("steps 4\n[a x1]\nkick x.x.\n");
    expect(ir!.instruments).toEqual({});
  });

  it("reports an inst parse error with its line number", () => {
    const { ir, errors } = parseTrack("steps 4\ninst lead = wobble\n[a x1]\nlead A1 . A1 .\n");
    expect(ir).toBeNull();
    expect(errors[0].line).toBe(2);
    expect(errors[0].message).toMatch(/wobble/);
  });
});

describe("parseTrack (Phase 3b — library)", () => {
  it("expands a kit into instruments for its track names", () => {
    const text = "steps 4\nuse kit synthwave\n[a x1]\nlead A1 . A1 .\n";
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    expect(ir!.instruments.lead.cutoff).toBe(3000); // brightlead
    expect(ir!.instruments.bass).toBeDefined();      // reese
    expect(ir!.instruments.pad).toBeDefined();       // softpad
  });

  it("lets an explicit inst override a kit assignment", () => {
    const text = "steps 4\nuse kit synthwave\ninst lead = preset pluck\n[a x1]\nlead A1 . A1 .\n";
    const { ir } = parseTrack(text);
    expect(ir!.instruments.lead.cutoff).toBe(2500); // pluck, not brightlead's 3000
  });

  it("lets a later kit override an earlier one", () => {
    const text = "steps 4\nuse kit synthwave\nuse kit house\n[a x1]\nlead A1 . A1 .\n";
    const { ir } = parseTrack(text);
    expect(ir!.instruments.lead.wave).toBe("square"); // house lead = stab (square)
  });

  it("errors on an unknown kit", () => {
    const { ir, errors } = parseTrack("steps 4\nuse kit nope\n[a x1]\nlead A1 . A1 .\n");
    expect(ir).toBeNull();
    expect(errors.some((e) => /Unknown kit "nope"/.test(e.message))).toBe(true);
  });

  it("errors on a malformed use line", () => {
    const { ir, errors } = parseTrack("steps 4\nuse wat\n[a x1]\nlead A1 . A1 .\n");
    expect(ir).toBeNull();
    expect(errors.some((e) => /use kit/.test(e.message))).toBe(true);
  });
});

describe("parseTrack (Phase 4a — imports)", () => {
  it("records a quoted use as an import with its line", () => {
    const { ir, errors, imports } = parseTrack(`steps 4\nuse "neon"\n[a x1]\nlead A1 . A1 .\n`);
    expect(errors).toEqual([]);
    expect(ir).not.toBeNull();
    expect(imports).toEqual([{ name: "neon", line: 2 }]);
  });

  it("still handles use kit and records no import", () => {
    const { imports, ir } = parseTrack(`steps 4\nuse kit synthwave\n[a x1]\nlead A1 . A1 .\n`);
    expect(imports).toEqual([]);
    expect(ir!.instruments.lead).toBeDefined();
  });

  it("does not treat a quoted use as a track row", () => {
    const { ir } = parseTrack(`steps 4\nuse "neon"\n[a x1]\nlead A1 . A1 .\n`);
    expect(ir!.sections[0].tracks.map((t) => t.name)).toEqual(["lead"]);
  });
});

describe("parseTrack (beats header)", () => {
  it("parses the beats header (default 4)", () => {
    expect(parseTrack("bpm 120\nkick x...x...x...x...").ir?.beats).toBe(4);
    expect(parseTrack("beats 3\nkick x...x...x...x...").ir?.beats).toBe(3);
  });
});

describe("parseTrack (Phase 4c — structural only)", () => {
  it("parses an instrument-only file to a non-null IR with no sections", () => {
    const { ir, errors } = parseTrack("inst lead = saw\n");
    expect(errors).toEqual([]);
    expect(ir).not.toBeNull();
    expect(ir!.sections).toEqual([]);
    expect(ir!.instruments.lead.wave).toBe("sawtooth");
  });

  it("does not reject an arrange naming a not-yet-known section (deferred to resolveSong)", () => {
    const { ir, errors } = parseTrack("steps 4\n[a x1]\nkick x.x.\narrange a bridge\n");
    expect(errors).toEqual([]);
    expect(ir!.arrange).toEqual(["a", "bridge"]);
  });
});

describe("scale header", () => {
  it("sets the scale descriptor and resolves degrees under it", () => {
    const { ir, errors } = parseTrack("scale A minor\nsteps 4\nlead 1 4 5 1");
    expect(errors).toEqual([]);
    expect(ir?.scale).toEqual({ root: "A", flavour: "minor", baseOctave: 3 });
    const lead = ir!.sections[0].tracks[0];
    expect(lead.steps[0]).toEqual({ type: "note", pitches: [noteToMidi("A3")], velocity: 0.8 }); // degree 1
    expect(lead.steps[2]).toEqual({ type: "note", pitches: [noteToMidi("E4")], velocity: 0.8 }); // degree 5
  });
  it("accepts an explicit base octave", () => {
    expect(parseTrack("scale C major 4\nsteps 1\nlead 1").ir?.scale).toEqual({ root: "C", flavour: "major", baseOctave: 4 });
  });
  it("defaults degrees to C major when no scale is set", () => {
    const { ir } = parseTrack("steps 1\nlead 1");
    expect(ir?.sections[0].tracks[0].steps[0]).toEqual({ type: "note", pitches: [noteToMidi("C3")], velocity: 0.8 });
  });
  it("errors on an unknown flavour", () => {
    const { ir, errors } = parseTrack("scale A wonky\nlead 1");
    expect(ir).toBeNull();
    expect(errors[0].message).toContain("scale flavour");
  });
  it("errors on a bad scale root with a clear message", () => {
    const { ir, errors } = parseTrack("scale Hb minor\nlead 1");
    expect(ir).toBeNull();
    expect(errors[0].message).toContain("scale root must be a note letter");
  });
});

describe("seed & humanize headers", () => {
  it("defaults to seed 1 and humanize 0", () => {
    const { ir } = parseTrack("kick x...x...x...x...");
    expect(ir?.seed).toBe(1);
    expect(ir?.humanize).toBe(0);
  });
  it("reads explicit seed and humanize", () => {
    expect(parseTrack("seed 7\nkick x...x...x...x...").ir?.seed).toBe(7);
    expect(parseTrack("humanize 0.5\nkick x...x...x...x...").ir?.humanize).toBe(0.5);
  });
});

describe("parseTrack (Phase 6 — fx lines)", () => {
  it("parses each bus with its keys", () => {
    const text = [
      "steps 4",
      "fx delay time 0.3 feedback 0.4 wet 0.5",
      "fx reverb room 0.84 damp 0.2 wet 0.35",
      "fx master compress 0.5",
      "[a x1]",
      "kick x.x.",
    ].join("\n");
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    expect(ir!.fx).toEqual({
      delay: { time: 0.3, feedback: 0.4, wet: 0.5 },
      reverb: { room: 0.84, damp: 0.2, wet: 0.35 },
      master: { compress: 0.5 },
    });
  });

  it("parses the delay sync key", () => {
    const { ir, errors } = parseTrack("steps 4\nfx delay sync 3 wet 0.4\n[a x1]\nkick x.x.\n");
    expect(errors).toEqual([]);
    expect(ir!.fx!.delay).toEqual({ sync: 3, wet: 0.4 });
  });

  it("merges keys across lines for the same bus (keeps both)", () => {
    const { ir, errors } = parseTrack("steps 4\nfx delay time 0.5\nfx delay wet 0.2\n[a x1]\nkick x.x.\n");
    expect(errors).toEqual([]);
    expect(ir!.fx!.delay).toEqual({ time: 0.5, wet: 0.2 });
  });

  it("last wins for a repeated key on the same bus", () => {
    const { ir, errors } = parseTrack("steps 4\nfx delay time 0.5\nfx delay time 0.7\n[a x1]\nkick x.x.\n");
    expect(errors).toEqual([]);
    expect(ir!.fx!.delay).toEqual({ time: 0.7 });
  });

  it("leaves ir.fx undefined when no fx lines are present", () => {
    const { ir } = parseTrack("steps 4\n[a x1]\nkick x.x.\n");
    expect(ir!.fx).toBeUndefined();
  });

  it("errors on an unknown bus", () => {
    const { ir, errors } = parseTrack("steps 4\nfx echo wet 0.5\n[a x1]\nkick x.x.\n");
    expect(ir).toBeNull();
    expect(errors[0].message).toMatch(/unknown fx bus "echo"/);
  });

  it("errors on an unknown key for a bus", () => {
    const { ir, errors } = parseTrack("steps 4\nfx reverb time 0.3\n[a x1]\nkick x.x.\n");
    expect(ir).toBeNull();
    expect(errors[0].message).toMatch(/unknown key "time" for fx reverb/);
  });

  it("errors on an odd token count (key with no value)", () => {
    const { ir, errors } = parseTrack("steps 4\nfx delay time\n[a x1]\nkick x.x.\n");
    expect(ir).toBeNull();
    expect(errors[0].message).toMatch(/key with no value/);
  });

  it("errors on a non-numeric value", () => {
    const { ir, errors } = parseTrack("steps 4\nfx delay time soon\n[a x1]\nkick x.x.\n");
    expect(ir).toBeNull();
    expect(errors[0].message).toMatch(/needs a number/);
  });

  it("errors on fx with no bus", () => {
    const { ir, errors } = parseTrack("steps 4\nfx\n[a x1]\nkick x.x.\n");
    expect(ir).toBeNull();
    expect(errors[0].message).toMatch(/needs a bus/);
  });

  it("does not treat an fx line as a track row", () => {
    const { ir } = parseTrack("steps 4\nfx master compress 0.5\n[a x1]\nkick x.x.\n");
    expect(ir!.sections[0].tracks.map((t) => t.name)).toEqual(["kick"]);
  });
});

describe("parseTrack (Phase 6 — section fades)", () => {
  it("parses fade out with a repeat", () => {
    const { ir, errors } = parseTrack("steps 4\n[a x2 fade out]\nkick x.x.\n");
    expect(errors).toEqual([]);
    expect(ir!.sections[0].repeat).toBe(2);
    expect(ir!.sections[0].fade).toBe("out");
  });

  it("parses fade in without a repeat", () => {
    const { ir, errors } = parseTrack("steps 4\n[b fade in]\nkick x.x.\n");
    expect(errors).toEqual([]);
    expect(ir!.sections[0].repeat).toBe(1);
    expect(ir!.sections[0].fade).toBe("in");
  });

  it("leaves fade undefined on a plain section", () => {
    const { ir } = parseTrack("steps 4\n[a x2]\nkick x.x.\n");
    expect(ir!.sections[0].fade).toBeUndefined();
  });

  it("errors with a malformed-section message on a bad fade word", () => {
    const { ir, errors } = parseTrack("steps 4\n[c fade sideways]\nkick x.x.\n");
    expect(ir).toBeNull();
    expect(errors[0].message).toMatch(/malformed section header/);
    expect(errors[0].line).toBe(2);
  });
});
