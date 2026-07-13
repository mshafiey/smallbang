import { describe, it, expect } from "vitest";
import { classifyHits } from "./classify";

const SR = 44100;
const decay = (i: number, tau = 0.03) => Math.exp(-i / (SR * tau));
function tone(freq: number, secs = 0.05, tau = 0.03): Float32Array {
  const n = Math.floor(SR * secs), b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = Math.sin((2 * Math.PI * freq * i) / SR) * decay(i, tau);
  return b;
}
// Equal-amplitude sum of tones (no averaging), so brightness (energy above 2 kHz) is controllable:
// a 2 kHz one-pole passes 1/(1+(f/2000)^2) of a tone's energy, so mix([500]) is dark, mix([500,6000])
// is ~mid, mix([9000,12000]) is bright.
function mix(fs: number[], secs = 0.05, tau = 0.03): Float32Array {
  const n = Math.floor(SR * secs), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (const f of fs) s += Math.sin((2 * Math.PI * f * i) / SR); b[i] = s * decay(i, tau); }
  return b;
}
function snare(): Float32Array {
  const body = tone(220, 0.05, 0.03), b = new Float32Array(body.length);
  let s = 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 2 ** 32) * 2 - 1; };
  for (let i = 0; i < b.length; i++) b[i] = body[i] * 0.7 + rnd() * 0.3 * decay(i, 0.02);
  return b;
}
// Lay hits in one buffer at given times, return the buffer + the onset times.
function build(specs: { t: number; sig: Float32Array }[]): { buf: Float32Array; times: number[] } {
  const dur = Math.max(...specs.map((s) => s.t)) + 0.2;
  const buf = new Float32Array(Math.floor(SR * dur));
  for (const s of specs) { const st = Math.floor(s.t * SR); for (let i = 0; i < s.sig.length && st + i < buf.length; i++) buf[st + i] += s.sig[i]; }
  return { buf, times: specs.map((s) => s.t) };
}

describe("classifyHits", () => {
  it("splits a dark/mid/bright set into kick/snare/hat", () => {
    const { buf, times } = build([
      { t: 0.1, sig: mix([500]) },              // dark   -> kick
      { t: 0.4, sig: mix([500, 6000]) },         // mid    -> snare
      { t: 0.7, sig: mix([9000, 12000]) },       // bright -> hat
    ]);
    expect(classifyHits(buf, SR, times)).toEqual(["kick", "snare", "hat"]);
  });
  it("separates darkest as kick even with NO sub-bass (relative brightness)", () => {
    const { buf, times } = build([
      { t: 0.1, sig: mix([600]) },               // darkest of the three, but >200 Hz (no sub-bass)
      { t: 0.4, sig: mix([600, 6000]) },          // mid brightness
      { t: 0.7, sig: mix([9000, 12000]) },        // brightest
    ]);
    expect(classifyHits(buf, SR, times)).toEqual(["kick", "snare", "hat"]);
  });
  it("a spectrally-uniform take collapses to snare, not three invented lanes", () => {
    const { buf, times } = build([{ t: 0.1, sig: snare() }, { t: 0.4, sig: snare() }, { t: 0.7, sig: snare() }]);
    expect(classifyHits(buf, SR, times).every((l) => l === "snare")).toBe(true);
  });
  it("a genuine sub-bass hit is always a kick", () => {
    const { buf, times } = build([{ t: 0.1, sig: tone(50, 0.12) }, { t: 0.4, sig: mix([10000]) }, { t: 0.7, sig: mix([11000]) }]);
    expect(classifyHits(buf, SR, times)[0]).toBe("kick");
  });
});
