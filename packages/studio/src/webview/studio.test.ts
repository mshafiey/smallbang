// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from "vitest";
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
    swapProject: (layers: any, clips: any, master: any, projectLen: any) => calls.push(["swapProject", layers, clips, master, projectLen]),
    seek: (pos: any) => calls.push(["seek", pos]),
    setClipMix: (i: any, l: any, r: any) => calls.push(["setClipMix", i, l, r]),
    sampleRate: 44100,
    updateLayer: (i: any, ir: any) => calls.push(["updateLayer", i]),
    setLayerMix: (i: any, l: any, r: any) => calls.push(["setLayerMix", i, l, r]),
    setMaster: (m: any) => calls.push(["setMaster", m]),
    play: async (from?: any) => calls.push(["play", from ?? 0]),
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
    // Grid painting is driven by pointerdown/up (not "click"); a click-without-movement gesture is
    // simulated the same way the grid panel's own tests do.
    cell.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    const edit = f.posted.find((m) => m.type === "edit");
    expect(edit).toMatchObject({ type: "edit", docId: "file://s.track" });
  });

  it("an ai-status for a DIFFERENT doc never paints the shown doc's AI panel", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() as any });
    f.send({ type: "text", docId: "file://s.track", kind: "song", text: SONG });
    (root.querySelector('.ptab[data-tab="ai"]') as HTMLButtonElement).click(); // render the AI pane
    f.send({ type: "ai-status", docId: "file://other.track", state: "busy", message: "Thinking…" });
    expect((root.querySelector("#p-ai .aistatus") as HTMLElement).textContent).toBe("");
    f.send({ type: "ai-status", docId: "file://s.track", state: "ok", message: "Applied — Ctrl+Z to undo" });
    expect((root.querySelector("#p-ai .aistatus") as HTMLElement).textContent).toBe("Applied — Ctrl+Z to undo");
  });

  it("a beatbox-status for a DIFFERENT doc never paints the shown doc's AI panel", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() as any });
    f.send({ type: "text", docId: "file://s.track", kind: "song", text: SONG });
    (root.querySelector('.ptab[data-tab="ai"]') as HTMLButtonElement).click();
    f.send({ type: "beatbox-status", docId: "file://other.track", state: "analyzing", message: "Analyzing…" });
    expect((root.querySelector("#p-ai .aistatus") as HTMLElement).textContent).toBe("");
    f.send({ type: "beatbox-status", docId: "file://s.track", state: "ok", message: "Beat from your voice — Ctrl+Z to undo" });
    expect((root.querySelector("#p-ai .aistatus") as HTMLElement).textContent).toBe("Beat from your voice — Ctrl+Z to undo");
  });

  it("beatbox recording state marks the panel busy and count-in is docId-filtered", () => {
    const f = fakeHost();
    mountStudio(root, f.host, { workletUri: "x.js", makeEngine: async () => fakeEngine() as any });
    f.send({ type: "text", docId: "file://s.track", kind: "song", text: SONG });
    (root.querySelector('.ptab[data-tab="ai"]') as HTMLButtonElement).click();
    f.send({ type: "beatbox-status", docId: "file://s.track", state: "recording", message: "Recording… beatbox now" });
    expect((root.querySelector("#p-ai .aistatus") as HTMLElement).textContent).toBe("Recording… beatbox now");
    expect((root.querySelector("#p-ai .btbrec") as HTMLButtonElement).disabled).toBe(true); // setup/recording → busy
    // count-in for the wrong doc, then the right doc — neither throws (WebAudio is absent in jsdom → no-op)
    expect(() => f.send({ type: "beatbox-countin", docId: "file://other.track", beatMs: 500, beats: 4 })).not.toThrow();
    expect(() => f.send({ type: "beatbox-countin", docId: "file://s.track", beatMs: 500, beats: 4 })).not.toThrow();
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
    const { encodeWav } = await import("smallbang-sound-engine");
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
    const { encodeWav } = await import("smallbang-sound-engine");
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

  it("engine pos events drive the project playhead in beats", async () => {
    const f = fakeHost(); const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: `bpm 120\nlayer d = "d.track"\n` });
    (root.querySelector("#play") as HTMLButtonElement).click();
    f.send({ type: "projectBundle", docId: "file://p.sb", master: 0.9, bpm: 120, clips: [], layers: [
      { index: 0, name: "d", layerDocId: "file://d.track", trackText: "bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n", gain: 0, pan: 0, kind: "note", placements: [{ atBeat: 0 }] },
    ] });
    await new Promise((r) => setTimeout(r, 0));
    (eng as any).onPos({ pos: 44100, when: 1 });    // 1 s @ 120 bpm = 2 beats
    const ph = root.querySelector(".tl-playhead") as HTMLElement;
    expect(ph.hidden).toBe(false);
    expect(ph.style.left).toBe("48px");             // 2 beats × 24 px/beat
    (root.querySelector("#stop") as HTMLButtonElement).click();
    expect((root.querySelector(".tl-playhead") as HTMLElement).hidden).toBe(true);
  });

  it("muting a lane zeroes its live mix on the next applyProjectMix", async () => {
    const f = fakeHost(); const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    const trackText = "bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n";
    const sb = `bpm 120\nlayer a = "a.track"\nmix\n  a gain 0dB pan 0\n`;
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: sb });
    (root.querySelector("#play") as HTMLButtonElement).click();
    f.send({ type: "projectBundle", docId: "file://p.sb", master: 0.9, bpm: 120, clips: [], layers: [
      { index: 0, name: "a", layerDocId: "file://a.track", trackText, gain: 0, pan: 0, kind: "note", placements: [{ atBeat: 0 }] },
    ] });
    await new Promise((r) => setTimeout(r, 0));
    eng.calls.length = 0;
    (root.querySelector('button[data-mute="a"]') as HTMLButtonElement).click();
    const mix = eng.calls.find((c) => c[0] === "setLayerMix" && c[1] === 0);
    expect(mix).toBeTruthy();
    expect(mix![2]).toBe(0);
    expect(mix![3]).toBe(0);
  });

  it("a fileChanged message re-requests the asset", async () => {
    const f = fakeHost(); const eng = fakeEngine();
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: `bpm 120\nlayer v = clip "v.wav"\n` });
    await new Promise((r) => setTimeout(r, 0));
    const before = f.posted.filter((m) => m.type === "rpc" && (m as any).method === "readProjectBytes").length;
    expect(before).toBeGreaterThan(0);
    f.send({ type: "rpcResult", reqId: (f.posted.find((m) => m.type === "rpc" && (m as any).method === "readProjectBytes") as any).reqId, result: null });
    await new Promise((r) => setTimeout(r, 0));      // entry settles to "missing"
    f.send({ type: "fileChanged", rel: "v.wav" });
    await new Promise((r) => setTimeout(r, 0));
    const after = f.posted.filter((m) => m.type === "rpc" && (m as any).method === "readProjectBytes").length;
    expect(after).toBeGreaterThan(before);
  });
});

describe("live rebuild + swap", () => {
  let root: HTMLElement;
  beforeEach(() => { root = document.createElement("div"); document.body.appendChild(root); });

  const trackText = "bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n";
  const SB = `bpm 120\nlayer a = "a.track"\n  at 0\nmix\n  a gain 0 pan 0\n`;
  const bundle = (intent?: "play" | "swap") => ({
    type: "projectBundle" as const, docId: "file://p.sb", master: 0.9, bpm: 120, clips: [], intent,
    layers: [{ index: 0, name: "a", layerDocId: "file://a.track", trackText, gain: 0, pan: 0, kind: "note" as const, placements: [{ atBeat: 0 }] }],
  });
  // A second fixture with a DIFFERENT note-layer count (2 vs the playing project's 1), used to
  // discriminate whether swap bookkeeping (`playingLayers`) was advanced BEFORE or AFTER the engine
  // accepted the swap: only a wrongly-advanced count can line up with this bundle's layer set.
  const SB2 = `bpm 120\nlayer a = "a.track"\nlayer b = "b.track"\nmix\n  a gain 0 pan 0\n  b gain 0 pan 0\n`;
  const bundle2 = (intent?: "play" | "swap") => ({
    type: "projectBundle" as const, docId: "file://p.sb", master: 0.9, bpm: 120, clips: [], intent,
    layers: [
      { index: 0, name: "a", layerDocId: "file://a.track", trackText, gain: 0, pan: 0, kind: "note" as const, placements: [{ atBeat: 0 }] },
      { index: 1, name: "b", layerDocId: "file://b.track", trackText, gain: 0, pan: 0, kind: "note" as const, placements: [{ atBeat: 0 }] },
    ],
  });
  async function playIt(f: ReturnType<typeof fakeHost>, eng: ReturnType<typeof fakeEngine>) {
    mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
    f.send({ type: "text", docId: "file://p.sb", kind: "project", text: SB });
    (root.querySelector("#play") as HTMLButtonElement).click();
    f.send(bundle());
    await vi.advanceTimersByTimeAsync(0);                     // engine promise hop
    expect(eng.calls.some((c) => c[0] === "play")).toBe(true);
  }

  it("a structural edit while playing posts ONE buildProject after the 250ms debounce; mix-only edits post none", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      // two structural changes inside the window coalesce
      f.send({ type: "text", docId: "file://p.sb", kind: "project", text: SB.replace("at 0", "at 2") });
      await vi.advanceTimersByTimeAsync(100);
      f.send({ type: "text", docId: "file://p.sb", kind: "project", text: SB.replace("at 0", "at 4") });
      await vi.advanceTimersByTimeAsync(250);
      expect(f.posted.filter((m) => m.type === "buildProject")).toHaveLength(1);
      // mix-only: fingerprint matches the one captured at startProject (no swap landed, so it is
      // still the ORIGINAL structure) → nothing scheduled
      f.send({ type: "text", docId: "file://p.sb", kind: "project", text: SB.replace("a gain 0", "a gain -6") });
      await vi.advanceTimersByTimeAsync(400);
      expect(f.posted.filter((m) => m.type === "buildProject")).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it("editing a playing project's note-layer .track schedules a rebuild", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);                                  // playing p.sb with layer a = a.track
      // a text push for the LAYER doc (a.track) whose content structurally changed
      f.send({ type: "text", docId: "file://a.track", kind: "song", text: trackText.replace("x...x...x...x...", "xxxxxxxxxxxxxxxx") });
      await vi.advanceTimersByTimeAsync(300);
      expect(f.posted.filter((m) => m.type === "buildProject")).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it("a .wav fileChanged for a playing project's clip schedules a rebuild", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      f.send({ type: "fileChanged", rel: "pulse.wav" });     // a clip the project uses changed on disk
      await vi.advanceTimersByTimeAsync(300);
      expect(f.posted.filter((m) => m.type === "buildProject")).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it("a swap bundle re-bakes and calls swapProject — play is NOT re-sent, playback state survives", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      const playsBefore = eng.calls.filter((c) => c[0] === "play").length;
      f.send(bundle("swap"));
      await vi.advanceTimersByTimeAsync(0);
      expect(eng.calls.some((c) => c[0] === "swapProject")).toBe(true);
      expect(eng.calls.filter((c) => c[0] === "play")).toHaveLength(playsBefore);
      expect(eng.calls.filter((c) => c[0] === "loadProject")).toHaveLength(1); // initial only
    } finally { vi.useRealTimers(); }
  });

  it("a swap bundle after Stop is dropped; Stop also cancels a pending rebuild", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      f.send({ type: "text", docId: "file://p.sb", kind: "project", text: SB.replace("at 0", "at 2") });
      (root.querySelector("#stop") as HTMLButtonElement).click();   // before the debounce fires
      await vi.advanceTimersByTimeAsync(300);
      expect(f.posted.filter((m) => m.type === "buildProject")).toHaveLength(0);
      f.send(bundle("swap"));                                       // a late in-flight bundle
      await vi.advanceTimersByTimeAsync(0);
      expect(eng.calls.some((c) => c[0] === "swapProject")).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it("a swapProject throw keeps the OLD bookkeeping (mix routing stays consistent with the engine)", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      // Swap to a bundle with a DIFFERENT layer count (2 note layers, not 1) so the test can tell
      // whether `playingLayers` was wrongly advanced before the throw: if it were, its length (2)
      // would line up with this bundle's layer set instead of the still-playing (1-layer) one.
      (eng as any).swapProject = () => { throw new Error("port dead"); };
      f.send(bundle2("swap"));
      await vi.advanceTimersByTimeAsync(0);
      expect(f.posted.some((m) => m.type === "error")).toBe(true); // the error surfaced non-blockingly
      eng.calls.length = 0;
      // Drive applyProjectMix's "instant path" (a project-doc text push while playing) with a shown
      // model that now matches the SWAP bundle's 2-layer set. This is the only way the OLD
      // bookkeeping (still 1 layer) and a wrongly-advanced one (2 layers) can be told apart:
      // note.length(2) === playingLayers.length only if bookkeeping was wrongly advanced pre-throw.
      f.send({ type: "text", docId: "file://p.sb", kind: "project", text: SB2 });
      // Correct: note.length(2) !== playingLayers.length(1, un-advanced) → mismatch → applyProjectMix
      // skips the whole block rather than pushing a mix at slot 1, which the engine never accepted.
      expect(eng.calls.some((c) => c[0] === "setLayerMix")).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it("an out-of-order swap bundle (stale seq) is dropped — audio never swaps backwards", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      f.send({ ...bundle("swap"), seq: 2 });                        // newer build lands first
      await vi.advanceTimersByTimeAsync(0);
      expect(eng.calls.filter((c) => c[0] === "swapProject")).toHaveLength(1);
      f.send({ ...bundle("swap"), seq: 1 });                        // slow older build lands last
      await vi.advanceTimersByTimeAsync(0);
      expect(eng.calls.filter((c) => c[0] === "swapProject")).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it("a text for a DIFFERENT doc never schedules a rebuild of the playing project", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      f.send({ type: "text", docId: "file://other.sb", kind: "project", text: SB.replace("at 0", "at 7") });
      await vi.advanceTimersByTimeAsync(400);
      expect(f.posted.filter((m) => m.type === "buildProject")).toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });

  it("ruler click while playing → engine.seek at the right sample position", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      const ruler = root.querySelector("#project-panel .tl-ruler") as HTMLElement;
      expect(ruler).toBeTruthy();
      ruler.dispatchEvent(new MouseEvent("click", { clientX: 96, bubbles: true })); // 4 beats @24ppb
      // 4 beats @120bpm = 2s @44100 = 88200 samples
      expect(eng.calls.at(-1)).toEqual(["seek", 88200]);
    } finally { vi.useRealTimers(); }
  });

  it("a ruler click on a DIFFERENT shown doc does not live-seek the playing project", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);                                  // playing file://p.sb
      f.send({ type: "text", docId: "file://other.sb", kind: "project", text: SB });
      const ruler = root.querySelector("#project-panel .tl-ruler") as HTMLElement;
      ruler.dispatchEvent(new MouseEvent("click", { clientX: 96, bubbles: true }));
      expect(eng.calls.some((c) => c[0] === "seek")).toBe(false);   // no live jump of p.sb
    } finally { vi.useRealTimers(); }
  });

  it("the position feed does not move the playhead of a DIFFERENT shown doc", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);                                    // playing file://p.sb
      f.send({ type: "text", docId: "file://other.sb", kind: "project", text: SB }); // now showing other.sb
      const ph = root.querySelector("#project-panel .tl-playhead") as HTMLElement;
      expect(ph.hidden).toBe(true);                            // parked, never played
      (eng as any).onPos({ pos: 44100, when: 1 });              // engine reports a position for p.sb
      expect(ph.hidden).toBe(true);                             // other.sb's playhead must not move
    } finally { vi.useRealTimers(); }
  });

  it("ruler click while stopped sets the start point; the next Play starts from it", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
      f.send({ type: "text", docId: "file://p.sb", kind: "project", text: SB });
      const ruler = root.querySelector("#project-panel .tl-ruler") as HTMLElement;
      ruler.dispatchEvent(new MouseEvent("click", { clientX: 96, bubbles: true }));
      expect(eng.calls.some((c) => c[0] === "seek")).toBe(false);   // stopped: no live seek
      (root.querySelector("#play") as HTMLButtonElement).click();
      f.send(bundle());
      await vi.advanceTimersByTimeAsync(0);
      expect(eng.calls.find((c) => c[0] === "play")![1]).toBe(88200);
    } finally { vi.useRealTimers(); }
  });

  it("a play-from marker set on one doc does not apply to another doc's Play", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      mountStudio(root, f.host, { workletUri: "x", makeEngine: async () => eng as any });
      f.send({ type: "text", docId: "file://a.sb", kind: "project", text: SB });
      (root.querySelector("#project-panel .tl-ruler") as HTMLElement)
        .dispatchEvent(new MouseEvent("click", { clientX: 96, bubbles: true })); // set startAtBeat on a.sb
      f.send({ type: "text", docId: "file://b.sb", kind: "project", text: SB });  // switch docs
      (root.querySelector("#play") as HTMLButtonElement).click();
      f.send({ ...bundle(), docId: "file://b.sb" });
      await vi.advanceTimersByTimeAsync(0);
      expect(eng.calls.find((c) => c[0] === "play")![1]).toBe(0);                 // NOT 88200
    } finally { vi.useRealTimers(); }
  });

  it("Stop resets the #step readout to idle", async () => {
    vi.useFakeTimers();
    try {
      const f = fakeHost(); const eng = fakeEngine();
      await playIt(f, eng);
      expect((root.querySelector("#step") as HTMLElement).textContent).toContain("playing");
      (root.querySelector("#stop") as HTMLButtonElement).click();
      expect((root.querySelector("#step") as HTMLElement).textContent).toBe("step –");
    } finally { vi.useRealTimers(); }
  });

  it("audition: clicking a sound card plays a one-shot preview through the engine", async () => {
    vi.useFakeTimers();
    try {
      const root = document.createElement("div");
      let push: (m: any) => void = () => {};
      const host = { post: () => {}, onMessage: (cb: any) => { push = cb; } } as any;
      const calls: string[] = [];
      const fakeEngine = {
        loadProject: (layers: any[]) => calls.push("load:" + Object.keys(layers[0].ir.instruments).join(",")),
        swapProject: () => {}, setClipMix: () => {}, sampleRate: 48000, updateLayer: () => {},
        setLayerMix: () => {}, setMaster: () => {}, seek: () => {},
        play: async () => { calls.push("play"); }, stop: () => calls.push("stop"),
        now: () => 0, setOnStep: () => {}, setOnPos: () => {},
      };
      mountStudio(root, host, { workletUri: "w", makeEngine: async () => fakeEngine as any });
      push({ type: "text", docId: "d", kind: "song", text: "steps 4\n\ninst lead = saw\n\n[a]\nlead C3 . . ." });
      (root.querySelector('#ptabs [data-tab="inspector"]') as HTMLElement).click();
      (root.querySelector('.scard[data-src="sine"]') as HTMLElement).click();
      await vi.advanceTimersByTimeAsync(20); // let the async engine chain settle
      expect(calls).toContain("load:p"); // the preview track's single instrument is named "p"
      expect(calls).toContain("play");
      // Past the preview body's auto-stop timer: the one-shot must actually stop itself, not leak.
      await vi.advanceTimersByTimeAsync(5000);
      expect(calls).toContain("stop");
    } finally { vi.useRealTimers(); }
  });
});
