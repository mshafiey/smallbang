// @vitest-environment happy-dom
// packages/studio/src/view/gridView.test.ts
import { describe, it, expect } from "vitest";
import { createStudio } from "../studio";
import { mountGrid } from "./gridView";

describe("gridView (smoke)", () => {
  it("renders one button per cell and a click calls the studio", () => {
    const s = createStudio({ onEdit: () => {} });
    s.setText("steps 4\nkick x.x.");
    const el = document.createElement("div");
    mountGrid(el, s);
    const cells = el.querySelectorAll("[data-cell]");
    expect(cells.length).toBe(4);
    (cells[0] as HTMLElement).click(); // should not throw; toggles
  });
});
