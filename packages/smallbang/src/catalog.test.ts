import { describe, it, expect } from "vitest";
import { LANGUAGE_CATALOG } from "./catalog";
import { parseTrack } from "./parser/parser";
import { parseInstrument, PARAM_KEYS } from "./parser/instrument";
import { PRESETS, KITS } from "./sounds/presets";
import { SAMPLES } from "./sounds/samples";
import { SCALE_FLAVOURS } from "./engine/notes";
import { LANE_KEYWORDS } from "./parser/blocks";
import { PACK_KEYWORDS } from "./parser/pack";
import { PROJECT_KEYWORDS } from "./parser/project";
import { CC_ALIASES } from "./engine/ccMap";

// A minimal playable body so header-only sources still parse.
const BODY = "\nkick x...x...x...x...\n";

describe("LANGUAGE_CATALOG", () => {
  it("lists presets and samples from the real registries", () => {
    expect([...LANGUAGE_CATALOG.presets].sort()).toEqual(Object.keys(PRESETS).sort());
    expect([...LANGUAGE_CATALOG.samples].sort()).toEqual(Object.keys(SAMPLES).sort());
    expect(LANGUAGE_CATALOG.kits).toBe(KITS);
  });

  it("every kit references a catalog preset", () => {
    for (const mapping of Object.values(LANGUAGE_CATALOG.kits)) {
      for (const preset of Object.values(mapping)) {
        expect(LANGUAGE_CATALOG.presets).toContain(preset);
      }
    }
  });

  it("every catalog header keyword is accepted by the parser", () => {
    for (const kw of LANGUAGE_CATALOG.header) {
      const { errors } = parseTrack(`${kw} 1${BODY}`);
      expect(errors, `header "${kw}" should parse`).toEqual([]);
    }
  });

  it("a non-catalog header keyword is rejected by the parser", () => {
    // `tempo` is now a block-lane keyword (not a header), so it no longer represents an unknown
    // keyword; use a word that is neither a header nor a block opener.
    const { errors } = parseTrack(`wobblegonk 120${BODY}`);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("every catalog wave is accepted as an inst source", () => {
    for (const wave of LANGUAGE_CATALOG.waves) {
      const r = parseInstrument(`inst x = ${wave}`, 1);
      expect(r.error, `wave "${wave}" should parse`).toBeUndefined();
      expect(r.spec?.wave).toBe(wave);
    }
  });

  it("instrument params mirror PARAM_KEYS exactly, each with a unit", () => {
    const names = LANGUAGE_CATALOG.instrumentParams.map((p) => p.name);
    expect(names.sort()).toEqual(Object.keys(PARAM_KEYS).sort());
    for (const p of LANGUAGE_CATALOG.instrumentParams) {
      expect(p.unit, `param "${p.name}" needs a unit`).not.toBe("");
      const r = parseInstrument(`inst x = sine ${p.name} 1`, 1);
      expect(r.error, `param "${p.name}" should parse`).toBeUndefined();
    }
  });

  it("scale flavours mirror the engine's flavour table and parse", () => {
    expect([...LANGUAGE_CATALOG.scaleFlavours].sort()).toEqual(Object.keys(SCALE_FLAVOURS).sort());
    for (const flavour of LANGUAGE_CATALOG.scaleFlavours) {
      const { errors } = parseTrack(`scale C ${flavour}${BODY}`);
      expect(errors, `flavour "${flavour}" should parse`).toEqual([]);
    }
  });

  it("presetVoices mirrors the PRESETS registry voices exactly", () => {
    expect(Object.keys(LANGUAGE_CATALOG.presetVoices).sort()).toEqual(Object.keys(PRESETS).sort());
    expect(LANGUAGE_CATALOG.presetVoices.pluck).toBe("synth");
    expect(LANGUAGE_CATALOG.presetVoices.kick808).toBe("sample");
  });
});

describe("catalog covers grammar primitives", () => {
  it("lists the four lane keywords", () => {
    expect(LANGUAGE_CATALOG.lanes.map((l) => l.keyword).sort()).toEqual(["auto", "bend", "tempo", "timeline"]);
  });
  it("lists auto aliases with cc numbers", () => {
    const cutoff = LANGUAGE_CATALOG.autoAliases.find((a) => a.name === "cutoff");
    expect(cutoff).toMatchObject({ cc: 74, param: "cutoff" });
  });
  it("lists the token modifiers @N / Hz / ->", () => {
    expect(LANGUAGE_CATALOG.tokenModifiers.map((t) => t.token).sort()).toEqual(["->", "@N", "Hz"]);
  });
  it("lanes/aliases cannot drift from the parser tables", () => {
    expect(LANGUAGE_CATALOG.lanes.map((l) => l.keyword).sort()).toEqual([...LANE_KEYWORDS].sort());
    expect(LANGUAGE_CATALOG.autoAliases.map((a) => a.name).sort()).toEqual(Object.keys(CC_ALIASES).sort());
  });
});

describe("catalog covers sample-pack keywords", () => {
  it("lists the five pack keywords, each with a syntax sketch", () => {
    expect(LANGUAGE_CATALOG.samplePack.map((k) => k.keyword)).toEqual([
      "sample", "art", "zone", "release", "amp",
    ]);
    for (const k of LANGUAGE_CATALOG.samplePack) {
      expect(k.syntax, `pack keyword "${k.keyword}" needs a syntax sketch`).not.toBe("");
    }
  });
  it("pack keywords cannot drift from the parser's PACK_KEYWORDS", () => {
    expect(LANGUAGE_CATALOG.samplePack.map((k) => k.keyword).sort()).toEqual([...PACK_KEYWORDS].sort());
  });
});

describe("catalog covers multi-layer project keywords", () => {
  it("lists the project keywords in source order, each with a syntax sketch", () => {
    expect(LANGUAGE_CATALOG.projectKeywords.map((k) => k.keyword)).toEqual([
      "layer", "clip", "mix", "master", "at", "gain", "pan", "fade", "trim", "loop", "limit",
    ]);
    for (const k of LANGUAGE_CATALOG.projectKeywords) {
      expect(k.syntax, `project keyword "${k.keyword}" needs a syntax sketch`).not.toBe("");
    }
  });
  it("project keywords cannot drift from the parser's PROJECT_KEYWORDS", () => {
    expect(LANGUAGE_CATALOG.projectKeywords.map((k) => k.keyword).sort()).toEqual([...PROJECT_KEYWORDS].sort());
  });
});
