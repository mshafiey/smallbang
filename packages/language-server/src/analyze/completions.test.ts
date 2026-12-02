import { describe, it, expect } from "vitest";
import { LANGUAGE_CATALOG } from "smallbang-sound-engine";
import { completions } from "./completions";
const labels = (text: string, line: number, col: number) => completions(text, line, col).map((c) => c.label);

describe("completions", () => {
  it("line start offers header + structural keywords", () => {
    const l = labels("", 0, 0);
    for (const h of LANGUAGE_CATALOG.header) expect(l).toContain(h);
    expect(l).toContain("inst");
    expect(l).toContain("tempo");   // a lane keyword
    expect(l).toContain("layer");   // a project keyword
  });
  it("after '= preset ' offers preset names", () => {
    const l = labels("inst lead = preset ", 0, 19);
    for (const p of LANGUAGE_CATALOG.presets) expect(l).toContain(p);
  });
  it("after a wave on an inst line offers params with unit detail", () => {
    const cs = completions("inst lead = saw ", 0, 16);
    const cutoff = cs.find((c) => c.label === "cutoff");
    expect(cutoff).toBeTruthy();
    expect(cutoff!.detail).toMatch(/Hz/);
  });
  it("after 'scale C ' offers scale flavours", () => {
    const l = labels("scale C ", 0, 8);
    for (const f of LANGUAGE_CATALOG.scaleFlavours) expect(l).toContain(f);
  });
  it("after 'auto lead ' offers auto aliases", () => {
    const l = labels("auto lead ", 0, 10);
    for (const a of LANGUAGE_CATALOG.autoAliases) expect(l).toContain(a.name);
  });
});
