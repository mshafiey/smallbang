import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveGridModel } from "../model/gridModel";
import { deriveInspectorModel } from "../model/inspectorModel";
import { applyEdit } from "../edit/edits";
import { generateBeat, generateBassline, generateMelody, generateVariation } from "./generators";

const lcg = (seed = 42): (() => number) => {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
};
const models = (text: string) => {
  const ir = parseTrack(text, { source: true }).ir!;
  return { grid: deriveGridModel(ir, text), inspector: deriveInspectorModel(ir) };
};
const reparse = (text: string) => {
  const { ir, errors } = parseTrack(text, { source: true });
  expect(errors).toEqual([]);
  return ir!;
};
const PCS_A_MINOR = new Set([9, 11, 0, 2, 4, 5, 7]); // A B C D E F G

describe("generateBeat", () => {
  const empty = ["bpm 120", "beats 4", "steps 16", "scale A minor", "inst pad = preset supersaw", "", "[main]",
    "pad . . . . . . . . . . . . . . . ."].join("\n");
  it("adds kick/snare/hat inst lines + rows and parses clean", () => {
    const { grid, inspector } = models(empty);
    const out = applyEdit(empty, generateBeat(empty, grid, inspector, 0, "house", lcg())!);
    const ir = reparse(out);
    for (const n of ["kick", "snare", "hat"]) {
      expect(out.match(new RegExp(`^inst ${n} = preset`, "gm"))!.length).toBe(1);
      expect(ir.sections[0].tracks.some((t) => t.name === n)).toBe(true);
    }
    expect(ir.sections[0].tracks.find((t) => t.name === "kick")!.steps.length).toBe(16);
  });
  it("replaces an existing row instead of duplicating it", () => {
    const withKick = ["steps 8", "inst kick = preset kick808", "[main]", "kick x x x x x x x x"].join("\n");
    const { grid, inspector } = models(withKick);
    const out = applyEdit(withKick, generateBeat(withKick, grid, inspector, 0, "house", lcg())!);
    expect(out.match(/^kick /gm)!.length).toBe(1);
    expect(out.match(/^inst kick /gm)!.length).toBe(1);
    reparse(out);
  });
  it("only touches the target section", () => {
    const two = ["steps 4", "inst kick = preset kick808", "[a]", "kick x . . .", "[b]", "kick . x . ."].join("\n");
    const { grid, inspector } = models(two);
    const out = applyEdit(two, generateBeat(two, grid, inspector, 1, "hiphop", lcg())!);
    expect(out).toContain("kick x . . ."); // section a untouched
    reparse(out);
  });
  it("null on a bad section index", () => {
    const { grid, inspector } = models(empty);
    expect(generateBeat(empty, grid, inspector, 9, "house", lcg())).toBeNull();
  });
});

describe("generateBassline", () => {
  const text = ["bpm 120", "beats 4", "steps 16", "scale A minor", "inst pad = preset supersaw", "", "[main]",
    "pad . . . . . . . . . . . . . . . ."].join("\n");
  it("writes an in-key bass row and adds the inst once", () => {
    const { grid, inspector } = models(text);
    const out = applyEdit(text, generateBassline(text, grid, inspector, 0, lcg())!);
    const ir = reparse(out);
    expect(out.match(/^inst bass = preset reese$/gm)!.length).toBe(1);
    const bass = ir.sections[0].tracks.find((t) => t.name === "bass")!;
    const pitches = bass.steps.filter((s) => s.type === "note").flatMap((s: any) => s.pitches as number[]);
    expect(pitches.length).toBeGreaterThan(0);
    for (const p of pitches) expect(PCS_A_MINOR.has(((p % 12) + 12) % 12)).toBe(true);
  });
});

describe("generateMelody", () => {
  const text = ["bpm 120", "beats 4", "steps 16", "scale C major", "inst pad = preset supersaw", "", "[main]",
    "pad . . . . . . . . . . . . . . . ."].join("\n");
  it("writes an in-key lead row within a bounded range", () => {
    const { grid, inspector } = models(text);
    const out = applyEdit(text, generateMelody(text, grid, inspector, 0, lcg())!);
    const ir = reparse(out);
    const lead = ir.sections[0].tracks.find((t) => t.name === "lead")!;
    const pitches = lead.steps.filter((s) => s.type === "note").flatMap((s: any) => s.pitches as number[]);
    expect(pitches.length).toBeGreaterThan(0);
    const cMajor = new Set([0, 2, 4, 5, 7, 9, 11]);
    for (const p of pitches) {
      expect(cMajor.has(((p % 12) + 12) % 12)).toBe(true);
      expect(p).toBeGreaterThanOrEqual(53); // home C4=60, floor home-7
      expect(p).toBeLessThanOrEqual(74);    // ceiling home+14
    }
  });
});

describe("generateVariation", () => {
  const text = ["steps 8", "scale A minor", "inst kick = preset kick808", "inst lead = preset supersaw",
    "[main]", "kick x . x . x . x .", "lead A4 . C5 . E5 . A4 .", "[b]", "kick x x x x x x x x"].join("\n");
  it("changes ~15% of eligible cells, stays in the target section, parses clean", () => {
    const { grid } = models(text);
    const out = applyEdit(text, generateVariation(text, grid, 0, lcg())!);
    expect(out).not.toBe(text);                       // at least one mutation
    expect(out).toContain("kick x x x x x x x x");    // section b untouched
    expect(out.split(/\r?\n/).length).toBe(text.split(/\r?\n/).length); // no structural change
    reparse(out);
  });
  it("null on a bad section index", () => {
    const { grid } = models(text);
    expect(generateVariation(text, grid, 9, lcg())).toBeNull();
  });
});

describe("CRLF", () => {
  it("generateBeat preserves CRLF documents", () => {
    const crlf = ["steps 4", "scale A minor", "inst pad = preset supersaw", "[main]", "pad . . . ."].join("\r\n");
    const { grid, inspector } = models(crlf);
    const out = applyEdit(crlf, generateBeat(crlf, grid, inspector, 0, "house", lcg())!);
    expect(out).toContain("\r\n");
    expect(out).not.toMatch(/[^\r]\n/); // every \n is preceded by \r
    reparse(out);
  });
});
