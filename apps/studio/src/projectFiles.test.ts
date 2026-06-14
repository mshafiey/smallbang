import { describe, it, expect } from "vitest";
import { buildProjectTree, modeForKind } from "./projectFiles";

const PACK_MANIFEST = 'sample softpad\nzone C1-C8 v0-127 "pad.wav" root A3\nrelease "tail.wav"\namp adsr 0.01 0 1 0.1';

describe("buildProjectTree", () => {
  it("groups the .sb, its layers, and referenced packs with their samples", () => {
    const tree = buildProjectTree({
      sbRel: "groovebox.sb",
      layers: [
        { name: "pad", kind: "note", file: "pad.track" },
        { name: "vox", kind: "clip", file: "vox.wav" },
      ],
      packManifests: { softpad: PACK_MANIFEST, bells: null },
    });
    expect(tree.project).toEqual({ rel: "groovebox.sb", label: "groovebox.sb", kind: "project", editable: true });
    expect(tree.layers.map((l) => [l.rel, l.kind, l.editable])).toEqual([
      ["pad.track", "note", true],
      ["vox.wav", "clip", false],
    ]);
    const softpad = tree.packs.find((p) => p.id === "softpad")!;
    expect(softpad.manifest).toEqual({ rel: "packs/softpad/pack.track", label: "softpad/pack.track", kind: "pack-manifest", editable: true });
    expect(softpad.samples.map((s) => s.rel).sort()).toEqual(["packs/softpad/pad.wav", "packs/softpad/tail.wav"]);
    expect(softpad.samples.every((s) => s.kind === "pack-sample" && !s.editable)).toBe(true);
    const bells = tree.packs.find((p) => p.id === "bells")!;
    expect(bells.samples).toEqual([]); // manifest missing on disk → listed, no samples
    expect(bells.manifest.editable).toBe(true);
  });
});

describe("modeForKind", () => {
  it("maps each file kind to an editor mode", () => {
    expect(modeForKind("project")).toBe("project");
    expect(modeForKind("note")).toBe("song");
    expect(modeForKind("pack-manifest")).toBe("text");
    expect(modeForKind("clip")).toBe("none");
    expect(modeForKind("pack-sample")).toBe("none");
  });
});
