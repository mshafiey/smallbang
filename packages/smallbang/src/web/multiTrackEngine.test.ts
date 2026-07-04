import { describe, it, expect } from "vitest";
import { MultiTrackEngine, type EnginePort } from "./multiTrackEngine";
import type { SongIR } from "../ir/types";
import { parseTrack } from "../parser/parser";

const ir = { bpm: 120, beats: 4, steps: 16 } as unknown as SongIR;

function fakePort(): EnginePort & { sent: any[]; fire(m: any): void } {
  const sent: any[] = [];
  let onmessage: ((e: { data: any }) => void) | null = null;
  return {
    sent,
    postMessage: (m: any) => sent.push(m),
    set onmessage(cb: any) { onmessage = cb; },
    get onmessage() { return onmessage as any; },
    fire: (m: any) => onmessage?.({ data: m }),
  };
}

describe("MultiTrackEngine (protocol)", () => {
  it("loadProject / updateLayer / setLayerMix / setMaster / play / stop post the right messages", () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    eng.loadProject([{ ir, gainL: 1, gainR: 1, windows: null }], [], 0.9, null);
    eng.updateLayer(0, ir);
    eng.setLayerMix(0, 0.5, 0.7);
    eng.setMaster(0.8);
    eng.stop();
    expect(p.sent).toEqual([
      { type: "loadProject", layers: [{ ir, gainL: 1, gainR: 1, windows: null }], clips: [], master: 0.9, projectLen: null },
      { type: "updateLayer", index: 0, ir },
      { type: "setLayerMix", index: 0, gainL: 0.5, gainR: 0.7 },
      { type: "setMaster", value: 0.8 },
      { type: "stop" },
    ]);
  });

  it("loadProject posts layers + clips + master; setClipMix posts mix; sampleRate defaults", () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    const clip = { samples: new Float32Array([0, 1]), offset: 10, gainL: 1, gainR: 1 };
    eng.loadProject([{ ir, gainL: 1, gainR: 1, windows: null }], [clip], 0.9, null);
    eng.setClipMix(0, 0.5, 0.7);
    expect(p.sent).toEqual([
      { type: "loadProject", layers: [{ ir, gainL: 1, gainR: 1, windows: null }], clips: [clip], master: 0.9, projectLen: null },
      { type: "setClipMix", index: 0, gainL: 0.5, gainR: 0.7 },
    ]);
    expect(eng.sampleRate).toBe(44100); // no AudioContext in the injected-port path → default
  });

  it("routes layer-tagged step events to setOnStep", () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    const steps: any[] = [];
    eng.setOnStep((i) => steps.push(i));
    p.fire({ type: "step", layer: 2, step: 3, posInSection: 5, section: "a", when: 1.5 });
    expect(steps).toEqual([{ layer: 2, step: 3, posInSection: 5, section: "a", when: 1.5 }]);
  });

  it("dispatches pos messages to setOnPos", () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    const seen: any[] = [];
    eng.setOnPos((i) => seen.push(i));
    p.fire({ type: "pos", pos: 1024, when: 1.5 });
    expect(seen).toEqual([{ pos: 1024, when: 1.5 }]);
  });

  it("swapProject posts the swap message with projectLen", () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    const ir = parseTrack("bpm 120\nsteps 4\nkick x...").ir!;
    eng.swapProject([{ ir, gainL: 1, gainR: 1, windows: [{ start: 0, end: 44100 }] }], [], 0.9, 88200);
    expect(p.sent.at(-1)).toEqual({
      type: "swapProject",
      layers: [{ ir, gainL: 1, gainR: 1, windows: [{ start: 0, end: 44100 }] }],
      clips: [], master: 0.9, projectLen: 88200,
    });
  });

  it("play posts from (default 0) and seek posts the target position", async () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    await eng.play();
    expect(p.sent.at(-1)).toEqual({ type: "play", from: 0 });
    await eng.play(88200);
    expect(p.sent.at(-1)).toEqual({ type: "play", from: 88200 });
    eng.seek(44100);
    expect(p.sent.at(-1)).toEqual({ type: "seek", pos: 44100 });
  });
});
