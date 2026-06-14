// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountExplorer } from "./projectExplorer";
import type { ProjectFileTree } from "./projectFiles";

const tree: ProjectFileTree = {
  project: { rel: "a.sb", label: "a.sb", kind: "project", editable: true },
  layers: [
    { rel: "pad.track", label: "pad.track", kind: "note", editable: true },
    { rel: "vox.wav", label: "vox.wav", kind: "clip", editable: false },
  ],
  packs: [{
    id: "softpad",
    manifest: { rel: "packs/softpad/pack.track", label: "softpad/pack.track", kind: "pack-manifest", editable: true },
    samples: [{ rel: "packs/softpad/pad.wav", label: "pad.wav", kind: "pack-sample", editable: false }],
  }],
};

describe("mountExplorer", () => {
  it("renders the groups and calls onSelect for an editable node", () => {
    const el = document.createElement("div");
    const onSelect = vi.fn();
    const ex = mountExplorer(el, { onSelect });
    ex.render(tree, "a.sb", ["pad.track"]);
    expect(el.querySelectorAll(".fnode").length).toBe(5);
    expect(el.querySelector('.fnode.active[data-rel="a.sb"]')).toBeTruthy();
    expect(el.querySelector('.fnode[data-rel="pad.track"] .dot')).toBeTruthy();
    (el.querySelector('[data-rel="pad.track"]') as HTMLElement).click();
    expect(onSelect).toHaveBeenCalledWith("pad.track");
    (el.querySelector('[data-rel="vox.wav"]') as HTMLElement).click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
