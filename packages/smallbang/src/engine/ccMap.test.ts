import { describe, it, expect } from "vitest";
import { resolveCcTarget } from "./ccMap";

describe("resolveCcTarget", () => {
  it("alias cutoff -> cc74 with a param", () => {
    expect(resolveCcTarget("cutoff")).toMatchObject({ cc: 74, param: "cutoff" });
  });
  it("alias pan -> cc10 with range", () => {
    expect(resolveCcTarget("pan")).toMatchObject({ cc: 10, param: "pan", range: [-1, 1] });
  });
  it("alias gain -> cc7 with range", () => {
    expect(resolveCcTarget("gain")).toMatchObject({ cc: 7, param: "gain", range: [0, 1] });
  });
  it("alias pressure -> cc-1 with range", () => {
    expect(resolveCcTarget("pressure")).toMatchObject({ cc: -1, param: "pressure", range: [0, 1] });
  });
  it("raw ccN -> that cc, no param", () => {
    expect(resolveCcTarget("cc20")).toEqual({ cc: 20, param: undefined });
  });
  it("sustain cc64 has no audio param (lane only)", () => {
    const t = resolveCcTarget("cc64");
    expect(t).toEqual({ cc: 64, param: undefined });
    expect(t?.param).toBeUndefined();
  });
  it("unknown alias -> null", () => {
    expect(resolveCcTarget("wibble")).toBeNull();
  });
  it("out-of-range cc -> null", () => {
    expect(resolveCcTarget("cc200")).toBeNull();
  });
});
