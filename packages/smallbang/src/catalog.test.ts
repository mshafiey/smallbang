import { describe, it, expect } from "vitest";
import { LANGUAGE_CATALOG } from "./catalog";
import { parseTrack } from "./parser/parser";
import { parseInstrument, PARAM_KEYS } from "./parser/instrument";
import { PRESETS, KITS } from "./sounds/presets";
import { SAMPLES } from "./sounds/samples";
import { SCALE_FLAVOURS } from "./engine/notes";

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
});
