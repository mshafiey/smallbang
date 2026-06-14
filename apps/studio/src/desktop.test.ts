// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { wireDesktop, type StudioBridge, type EditorPort, type MenuAction } from "./desktop";

function setup() {
  let text = "start";
  const editor: EditorPort = { getText: () => text, setText: (t) => { text = t; } };
  let menuCb: (a: MenuAction, d?: { text: string; path: string }) => void = () => {};
  const bridge: StudioBridge = {
    openInitial: vi.fn(async () => null),
    resolveImport: vi.fn(async () => null),
    save: vi.fn(async () => "/x/song.track"),
    saveAs: vi.fn(async () => "/x/new.track"),
    setDirty: vi.fn(),
    onMenu: (cb) => { menuCb = cb; },
  };
  wireDesktop(editor, bridge);
  return { editor, bridge, fire: (a: MenuAction, d?: { text: string; path: string }) => menuCb(a, d) };
}

describe("wireDesktop", () => {
  it("open loads text into the editor and clears dirty", () => {
    const { editor, bridge, fire } = setup();
    fire("open", { text: "loaded", path: "/x/song.track" });
    expect(editor.getText()).toBe("loaded");
    expect(bridge.setDirty).toHaveBeenCalledWith(false);
  });
  it("new clears the editor", () => {
    const { editor, fire } = setup();
    fire("new");
    expect(editor.getText()).toBe("");
  });
  it("save sends the current editor text to the bridge", async () => {
    const { bridge, fire } = setup();
    fire("save");
    expect(bridge.save).toHaveBeenCalledWith("start");
  });
  it("saveAs sends the current editor text to the bridge", () => {
    const { bridge, fire } = setup();
    fire("saveAs");
    expect(bridge.saveAs).toHaveBeenCalledWith("start");
  });
});
