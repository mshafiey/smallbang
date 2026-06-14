// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { wireDesktop, isProjectPath, type StudioBridge, type EditorPort, type MenuAction } from "./desktop";

function stubBridge(over: Partial<StudioBridge> = {}): StudioBridge {
  return {
    openInitial: vi.fn(async () => null),
    resolveImport: vi.fn(async () => null),
    save: vi.fn(async () => "/x/song.track"),
    saveAs: vi.fn(async () => "/x/new.track"),
    exportProject: vi.fn(async () => null),
    pickLayerFile: vi.fn(async () => null),
    readProjectFile: vi.fn(async () => null),
    writeProjectFile: vi.fn(async () => true),
    checkPacks: vi.fn(async () => []),
    setDirty: vi.fn(),
    onMenu: vi.fn(),
    ...over,
  };
}

function setup() {
  let text = "start";
  const editor: EditorPort = { getText: () => text, setText: (t) => { text = t; } };
  let menuCb: (a: MenuAction, d?: { text: string; path: string }) => void = () => {};
  const opened: string[] = [];
  const bridge = stubBridge({ onMenu: (cb) => { menuCb = cb; } });
  wireDesktop(editor, bridge, (p) => opened.push(p));
  return { editor, bridge, opened, fire: (a: MenuAction, d?: { text: string; path: string }) => menuCb(a, d) };
}

describe("isProjectPath", () => {
  it("matches .sb case-insensitively", () => {
    expect(isProjectPath("/x/a.sb")).toBe(true);
    expect(isProjectPath("/x/A.SB")).toBe(true);
  });
  it("rejects non-.sb", () => {
    expect(isProjectPath("/x/a.track")).toBe(false);
    expect(isProjectPath("")).toBe(false);
  });
});

describe("wireDesktop", () => {
  it("open loads text + fires onOpen with the path", () => {
    const { editor, bridge, opened, fire } = setup();
    fire("open", { text: "loaded", path: "/x/a.sb" });
    expect(editor.getText()).toBe("loaded");
    expect(bridge.setDirty).toHaveBeenCalledWith(false);
    expect(opened).toEqual(["/x/a.sb"]);
  });
  it("new clears the editor + fires onOpen with empty path", () => {
    const { editor, opened, fire } = setup();
    fire("new");
    expect(editor.getText()).toBe("");
    expect(opened).toEqual([""]);
  });
  it("save sends the current editor text", () => {
    const { bridge, fire } = setup();
    fire("save");
    expect(bridge.save).toHaveBeenCalledWith("start");
  });
  it("saveAs sends the current editor text", () => {
    const { bridge, fire } = setup();
    fire("saveAs");
    expect(bridge.saveAs).toHaveBeenCalledWith("start");
  });
  it("saveAs fires onOpen with the returned path so mode can update", async () => {
    const { bridge, opened, fire } = setup();
    (bridge.saveAs as ReturnType<typeof vi.fn>).mockResolvedValue("/x/p.sb");
    fire("saveAs");
    await new Promise((r) => setTimeout(r, 0));
    expect(opened).toContain("/x/p.sb");
  });
});
