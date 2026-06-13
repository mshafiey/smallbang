import { describe, it, expect } from "vitest";
import { hover } from "./hover";
describe("hover", () => {
  it("a param token shows its unit", () => {
    // "inst lead = saw cutoff 1200" — hover over "cutoff" (cols 16..22)
    const h = hover("inst lead = saw cutoff 1200", 0, 18);
    expect(h!.contents).toMatch(/cutoff/);
    expect(h!.contents).toMatch(/Hz/);
  });
  it("a preset token shows preset info", () => {
    const h = hover("inst bass = preset pluck", 0, 20);
    expect(h!.contents).toMatch(/pluck/);
    expect(h!.contents).toMatch(/preset/i);
  });
  it("a lane keyword shows its syntax", () => {
    const h = hover("tempo", 0, 2);
    expect(h!.contents).toMatch(/tempo/);
  });
  it("an unknown token returns null", () => {
    expect(hover("kick zzzzz", 0, 6)).toBeNull();
  });
});
