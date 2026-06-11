import { describe, it, expect } from "vitest";
import { DelayLine } from "./delay";

const SR = 1000;

describe("DelayLine", () => {
  it("echoes an impulse at the delay interval, decaying by feedback (wet added into out)", () => {
    const send = new Float32Array(SR);
    send[0] = 1;
    const out = new Float32Array(SR); // starts at zero -> receives wet only
    new DelayLine(SR, { time: 0.1, feedback: 0.5, wet: 1 }).processBlock(send, out, 0, SR);
    expect(out[100]).toBeCloseTo(1, 2);
    expect(out[200]).toBeCloseTo(0.5, 2);
    expect(out[0]).toBeCloseTo(0, 6);
  });

  it("produces identical output whether processed whole or in chunks", () => {
    const send = new Float32Array(SR);
    for (let i = 0; i < SR; i++) send[i] = Math.sin(i * 0.05);
    const whole = new Float32Array(SR);
    new DelayLine(SR, { time: 0.1, feedback: 0.4, wet: 0.5 }).processBlock(send, whole, 0, SR);
    const chunked = new Float32Array(SR);
    const dl = new DelayLine(SR, { time: 0.1, feedback: 0.4, wet: 0.5 });
    for (let off = 0; off < SR; off += 128) dl.processBlock(send, chunked, off, Math.min(128, SR - off));
    expect(Array.from(chunked)).toEqual(Array.from(whole));
  });

  it("reset() clears the tail so no stale echo carries over", () => {
    const SR2 = 1000;
    const dl = new DelayLine(SR2, { time: 0.1, feedback: 0.5, wet: 1 });
    const impulse = new Float32Array(SR2);
    impulse[0] = 1;
    dl.processBlock(impulse, new Float32Array(SR2), 0, SR2); // load the ring with echoes
    dl.reset();
    const out = new Float32Array(SR2); // silent input now
    dl.processBlock(new Float32Array(SR2), out, 0, SR2);
    expect(out.every((s) => s === 0)).toBe(true);
  });
});
