import { describe, it, expect } from "vitest";
import { createProjectWorkspace } from "./projectWorkspace";

describe("createProjectWorkspace", () => {
  it("tracks per-file buffers, active file, and dirty state without losing edits on switch", () => {
    const ws = createProjectWorkspace();
    ws.open("a.sb", "bpm 120\n");
    ws.setActive("a.sb");
    expect(ws.active()).toBe("a.sb");

    ws.open("pad.track", "steps 16\n");
    ws.setActive("pad.track");
    ws.edit("pad.track", "steps 16\nkick x...\n");
    expect(ws.dirtyRels()).toEqual(["pad.track"]);

    // switch away and back — the unsaved edit survives
    ws.setActive("a.sb");
    ws.setActive("pad.track");
    expect(ws.text("pad.track")).toBe("steps 16\nkick x...\n");

    ws.markSaved("pad.track");
    expect(ws.dirtyRels()).toEqual([]);
  });

  it("open is a no-op if the buffer already exists; edit only dirties on a real change", () => {
    const ws = createProjectWorkspace();
    ws.open("x.track", "one");
    ws.open("x.track", "DIFFERENT"); // ignored — buffer already present
    expect(ws.text("x.track")).toBe("one");
    ws.edit("x.track", "one");       // unchanged → not dirty
    expect(ws.dirtyRels()).toEqual([]);
    ws.edit("x.track", "two");
    expect(ws.dirtyRels()).toEqual(["x.track"]);
  });
});
