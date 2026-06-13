// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createStudio } from "../studio";
import { mountInspector } from "./inspectorView";
describe("inspectorView (smoke)", () => {
  it("renders an input per catalog param for an instrument", () => {
    const s = createStudio({ onEdit: () => {} });
    s.setText("inst lead = saw cutoff 1200\nlead C4 _ _ _\nsteps 4");
    const el = document.createElement("div");
    mountInspector(el, s);
    expect(el.querySelectorAll("[data-param]").length).toBeGreaterThan(0);
  });
});
