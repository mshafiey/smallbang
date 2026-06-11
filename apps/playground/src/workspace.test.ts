import { describe, it, expect } from "vitest";
import {
  createFile, renameFile, deleteFile, setContent,
  loadWorkspace, saveWorkspace, makeResolver, DEFAULT_WORKSPACE, type Workspace,
} from "./workspace";

const makeWs = (): Workspace => ({ active: "a", files: { a: "AAA", b: "BBB" } });

function stubLocalStorage(initial?: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

describe("workspace store", () => {
  it("createFile adds a unique name and activates it", () => {
    let ws = createFile(makeWs());
    expect(ws.files.untitled).toBe("");
    expect(ws.active).toBe("untitled");
    ws = createFile(ws);
    expect(ws.files.untitled2).toBeDefined();
  });

  it("renameFile moves content, updates active, rejects empty/duplicate", () => {
    const ws = makeWs();
    const r = renameFile(ws, "a", "c");
    expect("error" in r).toBe(false);
    const ws2 = r as Workspace;
    expect(ws2.files.c).toBe("AAA");
    expect(ws2.files.a).toBeUndefined();
    expect(ws2.active).toBe("c");
    expect("error" in renameFile(ws2, "c", "b")).toBe(true);
    expect("error" in renameFile(ws2, "c", "   ")).toBe(true);
  });

  it("deleteFile switches active off the deleted file and refuses the last", () => {
    let ws = deleteFile(makeWs(), "a"); // "a" was active
    expect(ws.files.a).toBeUndefined();
    expect(ws.active).toBe("b");
    const refused = deleteFile(ws, "b");
    expect(refused.files.b).toBe("BBB"); // last file kept
  });

  it("setContent updates a single file", () => {
    expect(setContent(makeWs(), "a", "NEW").files.a).toBe("NEW");
  });

  it("save then load round-trips through localStorage", () => {
    stubLocalStorage();
    const ws = setContent(makeWs(), "a", "ROUNDTRIP");
    saveWorkspace(ws);
    expect(loadWorkspace()).toEqual(ws);
  });

  it("loadWorkspace falls back to default on corrupt json", () => {
    stubLocalStorage({ "track.workspace": "{not json" });
    expect(loadWorkspace()).toEqual(DEFAULT_WORKSPACE);
  });

  it("makeResolver returns a workspace file, else falls back", async () => {
    const ws: Workspace = { active: "a", files: { a: "AAA" } };
    const resolve = makeResolver(() => ws, async (n) => (n === "ext" ? "EXT" : null));
    expect(await resolve("a")).toBe("AAA");
    expect(await resolve("ext")).toBe("EXT");
    expect(await resolve("missing")).toBeNull();
  });
});
