import { describe, it, expect } from "vitest";
import { visibleBlock } from "./cull";
describe("visibleBlock", () => {
  const V = 500, O = 200;
  it("includes blocks inside the viewport", () => { expect(visibleBlock(100, 50, 0, V, O)).toBe(true); });
  it("includes blocks within the overscan margin", () => { expect(visibleBlock(650, 40, 0, V, O)).toBe(true); }); // 650 < 500+200
  it("excludes blocks well past the overscan", () => { expect(visibleBlock(900, 40, 0, V, O)).toBe(false); });
  it("includes a block straddling the left edge after scroll", () => { expect(visibleBlock(280, 60, 300, V, O)).toBe(true); });
});
