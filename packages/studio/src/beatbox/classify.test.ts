import { describe, it, expect } from "vitest";
import { classifyHit } from "./classify";

const SR = 44100;
const decay = (i: number, tau = 0.03) => Math.exp(-i / (SR * tau));
function tone(freq: number, secs = 0.05, tau = 0.03): Float32Array {
  const n = Math.floor(SR * secs), b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = Math.sin((2 * Math.PI * freq * i) / SR) * decay(i, tau);
  return b;
}
function noiseBand(highs: number[], secs = 0.05, tau = 0.02): Float32Array {
  const n = Math.floor(SR * secs), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (const f of highs) s += Math.sin((2 * Math.PI * f * i) / SR); b[i] = (s / highs.length) * decay(i, tau); }
  return b;
}

describe("classifyHit", () => {
  it("low boomy tone -> kick", () => {
    expect(classifyHit(tone(60), SR, 0)).toBe("kick");
  });
  it("bright high content -> hat", () => {
    expect(classifyHit(noiseBand([9000, 11000, 13000]), SR, 0)).toBe("hat");
  });
  it("mid body + noise -> snare", () => {
    const body = tone(220, 0.05, 0.03);
    const buf = new Float32Array(body.length);
    let s = 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 2 ** 32) * 2 - 1; };
    for (let i = 0; i < buf.length; i++) buf[i] = body[i] * 0.7 + rnd() * 0.3 * decay(i, 0.02);
    expect(classifyHit(buf, SR, 0)).toBe("snare");
  });
});
