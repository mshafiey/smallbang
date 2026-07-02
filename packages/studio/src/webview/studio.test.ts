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
    loadProject: (layers: any, clips: any, master: any, projectLen: any) => calls.push(["loadProject", layers, clips, master, projectLen]),
    setClipMix: (i: any, l: any, r: any) => calls.push(["setClipMix", i, l, r]),
    sampleRate: 44100,
    updateLayer: (i: any, ir: any) => calls.push(["updateLayer", i]),
    setLayerMix: (i: any, l: any, r: any) => calls.push(["setLayerMix", i, l, r]),
    setMaster: (m: any) => calls.push(["setMaster", m]),
    play: async () => calls.push(["play"]),
    stop: () => calls.push(["stop"]),
    now: () => 0,
    setOnStep() {},
    onPos: undefined as undefined | ((i: any) => void),
    setOnPos(cb: any) { (this as any).onPos = cb; },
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
    expect(load[3]).toBe(null);
    expect(eng.calls.some((c) => c[0] === "play")).toBe(true);
  });

  it("project Play posts playProject, and a projectBundle loads + plays a multi-track set", async () => {
    const f = fakeHost();
    const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: `bpm 120\n` });
    (root.querySelector("#play") as HTMLButtonElement).click();
    expect(f.posted.some((m) => m.type === "playProject")).toBe(true);
    f.send({ type: "projectBundle", docId: "file://p.sb", master: 0.9, bpm: 120, clips: [], layers: [
      { index: 0, name: "drums", layerDocId: "file://drums.track", trackText: "bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n", gain: 0, pan: 0, kind: "note", placements: [{ atBeat: 0 }] },
    ] });
    await new Promise((r) => setTimeout(r, 0));
    const load = eng.calls.find((c) => c[0] === "loadProject");
    expect(load).toBeTruthy();
    expect(load[1].length).toBe(1);
    expect(eng.calls.some((c) => c[0] === "play")).toBe(true);
  });

  it("plays only note layers (clip skipped) and routes a live .sb mix edit to setLayerMix per layer", async () => {
    const f = fakeHost();
    const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    const trackText = "bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n";
    const sb = `bpm 120\nlayer a = "a.track"\nlayer b = "b.track"\nmix\n  a gain 0dB pan 0\n  b gain -3dB pan 0.5\nmaster limit -1dB\n`;
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: sb });
    (root.querySelector("#play") as HTMLButtonElement).click();
    // Bundle: 2 note layers that play + 1 clip layer that must be skipped live.
    f.send({ type: "projectBundle", docId: "file://p.sb", master: 0.9, bpm: 120, clips: [], layers: [
      { index: 0, name: "a", layerDocId: "file://a.track", trackText, gain: 0, pan: 0, kind: "note", placements: [{ atBeat: 0 }] },
      { index: 1, name: "b", layerDocId: "file://b.track", trackText, gain: -3, pan: 0.5, kind: "note", placements: [{ atBeat: 0 }] },
      { index: 2, name: "clip", layerDocId: "file://c.wav", trackText: "", gain: 0, pan: 0, kind: "clip", placements: [{ atBeat: 0 }] },
    ] });
    await new Promise((r) => setTimeout(r, 0));
    const load = eng.calls.find((c) => c[0] === "loadProject");
    expect(load[1].length).toBe(2); // clip skipped, 2 note layers loaded

    // A live .sb mix edit (docId is the project, not a layer) → applyProjectMix per compacted index.
    eng.calls.length = 0;
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: sb });
    expect(eng.calls.some((c) => c[0] === "setLayerMix" && c[1] === 0)).toBe(true);
    expect(eng.calls.some((c) => c[0] === "setLayerMix" && c[1] === 1)).toBe(true);
    expect(eng.calls.some((c) => c[0] === "setMaster")).toBe(true);
  });

  it("project Play with a clip bundle bakes + loads the clip and plays", async () => {
    const f = fakeHost(); const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: `bpm 120\n` });
    (root.querySelector("#play") as HTMLButtonElement).click();
    const { encodeWav } = await import("smallbang");
    const { bytesToBase64 } = await import("./bytes");
    // The bundle carries the WAV as base64 (it must survive the extension->webview boundary).
    const wav = bytesToBase64(new Uint8Array(encodeWav(new Float32Array([0.1, 0.2, 0.3, 0.4]), 44100)));
    f.send({ type: "projectBundle", docId: "file://p.sb", master: 0.9, bpm: 120, layers: [], clips: [
      { index: 0, name: "vox", layerDocId: "file://vocal.wav", wav, gain: 0, pan: 0, placements: [{ atBeat: 0 }] },
    ] });
    await new Promise((r) => setTimeout(r, 0));
    const load = eng.calls.find((c) => c[0] === "loadProject");
    expect(load[2].length).toBe(1);            // one baked clip
    expect(load[2][0].samples.length).toBe(4); // baked at 44100 == source rate
    expect(load[4]).toBe(4);                   // projectLen = the clip body (only lane)
    expect(eng.calls.some((c) => c[0] === "play")).toBe(true);
  });

  it("a clip layer with two placements loads two slots, and a mix edit updates both", async () => {
    const f = fakeHost(); const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    const sb = [`bpm 120`, `layer vox = clip "vocal.wav"`, `  at 0`, `  at 1 gain -6`, `mix`, `  vox gain 0dB pan 0`].join("\n") + "\n";
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: sb });
    (root.querySelector("#play") as HTMLButtonElement).click();
    const { encodeWav } = await import("smallbang");
    const { bytesToBase64 } = await import("./bytes");
    const wav = bytesToBase64(new Uint8Array(encodeWav(new Float32Array([0.1, 0.2, 0.3, 0.4]), 44100)));
    f.send({ type: "projectBundle", docId: "file://p.sb", master: 0.9, bpm: 120, layers: [], clips: [
      { index: 0, name: "vox", layerDocId: "file://vocal.wav", wav, gain: 0, pan: 0, placements: [{ atBeat: 0 }, { atBeat: 1, gain: -6 }] },
    ] });
    await new Promise((r) => setTimeout(r, 0));
    const load = eng.calls.find((c) => c[0] === "loadProject");
    expect(load[2].length).toBe(2);                          // one slot per placement
    expect(load[2][0].offset).toBe(0);
    expect(load[2][1].offset).toBe(22050);                   // beat 1 @120bpm, 44100Hz
    expect(load[4]).toBe(22054);                             // projectLen = last offset + body
    // A live .sb mix edit re-derives the gains of BOTH slots of the lane.
    eng.calls.length = 0;
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: sb });
    expect(eng.calls.some((c) => c[0] === "setClipMix" && c[1] === 0)).toBe(true);
    expect(eng.calls.some((c) => c[0] === "setClipMix" && c[1] === 1)).toBe(true);
  });
});
