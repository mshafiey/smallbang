import { describe, it, expect } from "vitest";
import { fitsGrid } from "./quantize";
describe("fitsGrid", () => {
  it("on-grid 1/16 beats fit", () => { expect(fitsGrid([0, 0.25, 0.5, 0.75], 16, 4)).toBe(true); });
  it("off-grid beats do not fit at 1/16", () => { expect(fitsGrid([0, 0.33, 0.66], 16, 4)).toBe(false); });
});
