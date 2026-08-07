import { describe, it, expect } from "vitest";
import { WorkletEngine } from "./workletEngine";
import type { EnginePort } from "./multiTrackEngine";
import type { SongIR } from "../ir/types";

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

describe("WorkletEngine (protocol)", () => {
  it("load() posts a single-layer loadProject, matching what the worklet actually handles", () => {
    const p = fakePort();
    const eng = new WorkletEngine(p);
    eng.load(ir);
    expect(p.sent).toEqual([
      { type: "loadProject", layers: [{ ir, gainL: 1, gainR: 1, windows: null }], clips: [], master: null, projectLen: null },
    ]);
  });

  it("update() before any load() bootstraps via loadProject — updateLayer on an empty track array is a silent no-op in the worklet", () => {
    const p = fakePort();
    const eng = new WorkletEngine(p);
    eng.update(ir);
    expect(p.sent).toEqual([
      { type: "loadProject", layers: [{ ir, gainL: 1, gainR: 1, windows: null }], clips: [], master: null, projectLen: null },
    ]);
  });

  it("update() after load() (or after an earlier update()) posts updateLayer, not another loadProject", () => {
    const p = fakePort();
    const eng = new WorkletEngine(p);
    eng.load(ir);
    eng.update(ir);
    expect(p.sent).toEqual([
      { type: "loadProject", layers: [{ ir, gainL: 1, gainR: 1, windows: null }], clips: [], master: null, projectLen: null },
      { type: "updateLayer", index: 0, ir },
    ]);
  });

  it("a second bare update() (no load() in between) also posts updateLayer, not loadProject again", () => {
    const p = fakePort();
    const eng = new WorkletEngine(p);
    eng.update(ir); // bootstraps
    eng.update(ir); // now updates
    expect(p.sent).toEqual([
      { type: "loadProject", layers: [{ ir, gainL: 1, gainR: 1, windows: null }], clips: [], master: null, projectLen: null },
      { type: "updateLayer", index: 0, ir },
    ]);
  });

  it("routes step events to setOnStep", () => {
    const p = fakePort();
    const eng = new WorkletEngine(p);
    const steps: any[] = [];
    eng.setOnStep((i) => steps.push(i));
    p.fire({ type: "step", layer: 0, step: 3, posInSection: 5, section: "a", when: 1.5 });
    expect(steps).toEqual([{ step: 3, posInSection: 5, section: "a", when: 1.5 }]);
  });
});
