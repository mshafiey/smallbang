// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { mountStudio } from "./studio";
import type { InboundMessage, OutboundMessage } from "./host";

function fakeHost() {
  let cb: (m: InboundMessage) => void = () => {};
  const posted: OutboundMessage[] = [];
  return {
    posted,
    host: {
      post: (m: OutboundMessage) => posted.push(m),
      onMessage: (f: (m: InboundMessage) => void) => { cb = f; },
    },
    send: (m: InboundMessage) => cb(m),
  };
}

const SONG = `bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n`;

function fakeEngine() {
  const calls: any[] = [];
  return {
    calls,
    loadProject: (layers: any, master: any) => calls.push(["loadProject", layers, master]),
    updateLayer: (i: any, ir: any) => calls.push(["updateLayer", i]),
    setLayerMix: (i: any, l: any, r: any) => calls.push(["setLayerMix", i, l, r]),
    setMaster: (m: any) => calls.push(["setMaster", m]),
    play: async () => calls.push(["play"]),
    stop: () => calls.push(["stop"]),
    now: () => 0,
    setOnStep() {},
  };
}

describe("mountStudio", () => {
  let root: HTMLElement;
  beforeEach(() => { root = document.createElement("div"); document.body.appendChild(root); });

  it("posts ready on mount", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() as any });
    expect(f.posted.some((m) => m.type === "ready")).toBe(true);
  });

  it("renders song panels when a song text arrives and toggling a cell posts an edit", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() as any });
    f.send({ type: "text", docId: "file://s.track", kind: "song", text: SONG });
    const cell = root.querySelector('#p-grid .cells button[data-c]') as HTMLButtonElement;
    expect(cell).toBeTruthy();
    cell.click();
    const edit = f.posted.find((m) => m.type === "edit");
    expect(edit).toMatchObject({ type: "edit", docId: "file://s.track" });
  });

  it("switches to the project view for a project text", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() as any });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: `project demo\nmaster -1\n` });
    expect((root.querySelector("#project-panel") as HTMLElement).hidden).toBe(false);
    expect((root.querySelector("#panels") as HTMLElement).hidden).toBe(true);
  });

  it("song Play loads one centered layer (master null) then plays", async () => {
    const f = fakeHost();
    const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    f.send({ type: "text", docId: "file://s.track", kind: "song", text: SONG });
    (root.querySelector("#play") as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    const load = eng.calls.find((c) => c[0] === "loadProject");
    expect(load).toBeTruthy();
    expect(load[1].length).toBe(1);
    expect(load[1][0].gainL).toBe(1);
    expect(load[1][0].gainR).toBe(1);
    expect(load[2]).toBe(null);
    expect(eng.calls.some((c) => c[0] === "play")).toBe(true);
  });

  it("project Play posts playProject, and a projectBundle loads + plays a multi-track set", async () => {
    const f = fakeHost();
    const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: `bpm 120\n` });
    (root.querySelector("#play") as HTMLButtonElement).click();
    expect(f.posted.some((m) => m.type === "playProject")).toBe(true);
    f.send({ type: "projectBundle", docId: "file://p.sb", master: 0.9, layers: [
      { index: 0, name: "drums", layerDocId: "file://drums.track", trackText: "bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n", gain: 0, pan: 0, kind: "note" },
    ] });
    await new Promise((r) => setTimeout(r, 0));
    const load = eng.calls.find((c) => c[0] === "loadProject");
    expect(load).toBeTruthy();
    expect(load[1].length).toBe(1);
    expect(eng.calls.some((c) => c[0] === "play")).toBe(true);
  });
});
