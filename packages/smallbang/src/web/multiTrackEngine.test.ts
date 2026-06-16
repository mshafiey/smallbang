import { describe, it, expect } from "vitest";
import { MultiTrackEngine, type EnginePort } from "./multiTrackEngine";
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

describe("MultiTrackEngine (protocol)", () => {
  it("loadProject / updateLayer / setLayerMix / setMaster / play / stop post the right messages", () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    eng.loadProject([{ ir, gainL: 1, gainR: 1 }], 0.9);
    eng.updateLayer(0, ir);
    eng.setLayerMix(0, 0.5, 0.7);
    eng.setMaster(0.8);
    eng.stop();
    expect(p.sent).toEqual([
      { type: "loadProject", layers: [{ ir, gainL: 1, gainR: 1 }], master: 0.9 },
      { type: "updateLayer", index: 0, ir },
      { type: "setLayerMix", index: 0, gainL: 0.5, gainR: 0.7 },
      { type: "setMaster", value: 0.8 },
      { type: "stop" },
    ]);
  });

  it("routes layer-tagged step events to setOnStep", () => {
    const p = fakePort();
    const eng = new MultiTrackEngine(p);
    const steps: any[] = [];
    eng.setOnStep((i) => steps.push(i));
    p.fire({ type: "step", layer: 2, step: 3, posInSection: 5, section: "a", when: 1.5 });
    expect(steps).toEqual([{ layer: 2, step: 3, posInSection: 5, section: "a", when: 1.5 }]);
  });
});
