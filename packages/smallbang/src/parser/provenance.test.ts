import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser";
import type { SourceSpan } from "../ir/types";

// Helper: the exact source text a span covers.
function slice(text: string, loc: SourceSpan): string {
  return text.split(/\r?\n/)[loc.line - 1].slice(loc.startCol, loc.endCol);
}

describe("step + track provenance", () => {
  it("grid-string steps get per-char spans that slice back to the char", () => {
    const text = ["steps 4", "kick x.x."].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const steps = ir.sections[0].tracks[0].steps;
    expect(slice(text, steps[0].loc!)).toBe("x");
    expect(slice(text, steps[1].loc!)).toBe(".");
    expect(slice(text, steps[2].loc!)).toBe("x");
  });

  it("spaced note tokens get token spans", () => {
    const text = ["steps 4", "lead C4 E4 G4 _"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const steps = ir.sections[0].tracks[0].steps;
    expect(slice(text, steps[0].loc!)).toBe("C4");
    expect(slice(text, steps[1].loc!)).toBe("E4");
  });

  it("track loc is the row name token", () => {
    const text = ["steps 4", "kick x x x x"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    expect(slice(text, ir.sections[0].tracks[0].loc!)).toBe("kick");
  });

  it("default parse leaves step.loc undefined", () => {
    const ir = parseTrack(["steps 4", "kick x.x."].join("\n")).ir!;
    expect(ir.sections[0].tracks[0].steps[0].loc).toBeUndefined();
  });

  it("count token shares one span across its N steps", () => {
    const text = ["steps 4", "hat 2x 2."].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const steps = ir.sections[0].tracks[0].steps;
    expect(steps[0].loc).toEqual(steps[1].loc);     // both from "2x"
    expect(slice(text, steps[0].loc!)).toBe("2x");
    expect(steps[2].loc).toEqual(steps[3].loc);     // both from "2."
    expect(slice(text, steps[2].loc!)).toBe("2.");
  });

  it("transform-tail rows: track.loc set, bodyLoc + step.loc undefined (edit-in-code boundary)", () => {
    // `x.x.` grid strings only get spans on the single-token fast path; with a transform tail the
    // row uses spaced tokens. Either way the transform tail drops all step/body provenance.
    const text = ["steps 4", "kick x x x x rev"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const track = ir.sections[0].tracks[0];
    expect(slice(text, track.loc!)).toBe("kick");
    expect(track.bodyLoc).toBeUndefined();
    expect(track.steps.every((s) => s.loc === undefined)).toBe(true);
  });
});

describe("header/scale/section/arrange provenance", () => {
  it("header value spans slice to the value", () => {
    const text = ["bpm 120", "steps 8", "kick x x x x x x x x"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    expect(slice(text, ir.headerLocs!.bpm)).toBe("120");
    expect(slice(text, ir.headerLocs!.steps)).toBe("8");
  });
  it("scale loc slices to the whole scale line", () => {
    const text = ["scale C minor", "steps 4", "kick x x x x"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    expect(slice(text, ir.scaleLoc!)).toBe("scale C minor");
  });
  it("section header + arrange tokens", () => {
    const text = ["steps 4", "[verse x2]", "kick x x x x", "[chorus]", "kick x x x x", "arrange verse chorus"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    expect(slice(text, ir.sections[0].loc!)).toBe("[verse x2]");
    expect(slice(text, ir.arrangeLoc!)).toBe("arrange verse chorus");
    expect(slice(text, ir.arrangeTokenLocs![0])).toBe("verse");
    expect(slice(text, ir.arrangeTokenLocs![1])).toBe("chorus");
  });
  it("default parse leaves header/scale/section/arrange locs undefined", () => {
    const text = ["bpm 120", "steps 4", "scale C minor", "[verse]", "kick x x x x", "arrange verse"].join("\n");
    const ir = parseTrack(text).ir!;
    expect(ir.headerLocs).toBeUndefined();
    expect(ir.scaleLoc).toBeUndefined();
    expect(ir.sections[0].loc).toBeUndefined();
    expect(ir.arrangeLoc).toBeUndefined();
    expect(ir.arrangeTokenLocs).toBeUndefined();
  });
});

describe("instrument + fx provenance", () => {
  it("instrument param value spans slice to the values", () => {
    const text = "inst lead = saw cutoff 1200 reverb 0.3";
    const ir = parseTrack(text, { source: true }).ir!;
    const inst = ir.instruments.lead;
    expect(slice(text, inst.paramLocs!.cutoff)).toBe("1200");
    expect(slice(text, inst.paramLocs!.reverb)).toBe("0.3");
    expect(slice(text, inst.loc!)).toBe("lead"); // anchor = instrument name
  });
  it("preset instrument param value spans skip the preset name", () => {
    const text = "inst bass = preset pluck cutoff 800";
    const ir = parseTrack(text, { source: true }).ir!;
    const inst = ir.instruments.bass;
    expect(slice(text, inst.paramLocs!.cutoff)).toBe("800");
    expect(slice(text, inst.loc!)).toBe("bass");
  });
  it("sample instrument param value spans skip the sample name", () => {
    const text = "inst hit = sample 808clap pan 0.5";
    const ir = parseTrack(text, { source: true }).ir!;
    const inst = ir.instruments.hit;
    expect(slice(text, inst.paramLocs!.pan)).toBe("0.5");
    expect(slice(text, inst.loc!)).toBe("hit");
  });
  it("fx value spans keyed bus.key", () => {
    const text = "fx delay wet 0.5 feedback 0.2";
    const ir = parseTrack(text, { source: true }).ir!;
    expect(slice(text, ir.fxLocs!["delay.wet"])).toBe("0.5");
    expect(slice(text, ir.fxLocs!["delay.feedback"])).toBe("0.2");
  });
  it("instrument with no params: loc set, paramLocs omitted", () => {
    const text = "inst lead = saw";
    const ir = parseTrack(text, { source: true }).ir!;
    const inst = ir.instruments.lead;
    expect(slice(text, inst.loc!)).toBe("lead");
    expect(inst.paramLocs).toBeUndefined();
  });
  it("default parse leaves instrument/fx locs undefined", () => {
    const text = ["inst lead = saw cutoff 1200", "fx delay wet 0.5"].join("\n");
    const ir = parseTrack(text).ir!;
    expect(ir.instruments.lead.loc).toBeUndefined();
    expect(ir.instruments.lead.paramLocs).toBeUndefined();
    expect(ir.fxLocs).toBeUndefined();
  });
});

describe("lane provenance", () => {
  it("tempo point line + value span", () => {
    const text = ["tempo", "  0 120", "  4 140"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const pts = ir.lanes!.tempo!.points;
    expect(pts[1].loc!.line).toBe(3);
    expect(slice(text, pts[1].valueLoc!)).toBe("140");
  });
  it("bend lane target + point", () => {
    const text = ["steps 4", "lead C4 _ _ _", "bend lead", "  1.5 +2"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const lane = ir.lanes!.bends[0];
    expect(slice(text, lane.targetLoc!)).toBe("lead");
    expect(slice(text, lane.points[0].valueLoc!)).toBe("+2");
  });
  it("auto lane: opener, target, and point value spans", () => {
    const text = ["steps 4", "lead C4 _ _ _", "auto lead cutoff", "  0 40"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const lane = ir.lanes!.autos[0];
    expect(slice(text, lane.loc!)).toBe("auto lead cutoff");
    expect(slice(text, lane.targetLoc!)).toBe("lead");
    expect(slice(text, lane.points[0].valueLoc!)).toBe("40");
  });
  it("timeline lane: target name and event time/note/dur spans", () => {
    const text = ["steps 4", "lead C4 _ _ _", "timeline lead", "  0 C4 0.5"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const tl = ir.lanes!.timelines[0];
    expect(slice(text, tl.targetLoc!)).toBe("lead");
    const ev = tl.events[0];
    expect(slice(text, ev.timeLoc!)).toBe("0");
    expect(slice(text, ev.noteLoc!)).toBe("C4");
    expect(slice(text, ev.durLoc!)).toBe("0.5");
  });
  it("tempo lane: opener loc slices to the opener line", () => {
    const text = ["tempo", "  0 120"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    expect(slice(text, ir.lanes!.tempo!.loc!)).toBe("tempo");
  });
  it("error inside a block with a leading blank reports the correct raw line", () => {
    const text = ["tempo", "", "  0 120", "  4 fast"].join("\n");
    const r = parseTrack(text, { source: true });
    expect(r.errors[0].line).toBe(4);
  });
  it("default parse leaves lane locs undefined", () => {
    const text = ["tempo", "  0 120"].join("\n");
    const ir = parseTrack(text).ir!;
    expect(ir.lanes!.tempo!.points[0].loc).toBeUndefined();
    expect(ir.lanes!.tempo!.points[0].valueLoc).toBeUndefined();
  });
});
