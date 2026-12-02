import { describe, it, expect } from "vitest";
import { parseTrack, encodeWav } from "smallbang-sound-engine";
import { deriveGridModel } from "../model/gridModel";
import { deriveInspectorModel } from "../model/inspectorModel";
import { applyEdit } from "../edit/edits";
import { voiceToRows } from "./voiceToRows";

const SR = 44100;
const decay = (i: number, tau = 0.03) => Math.exp(-i / (SR * tau));
function tone(freq: number, secs = 0.06, tau = 0.03): Float32Array {
  const n = Math.floor(SR * secs), b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = Math.sin((2 * Math.PI * freq * i) / SR) * decay(i, tau);
  return b;
}
function highs(fs: number[], secs = 0.05, tau = 0.02): Float32Array {
  const n = Math.floor(SR * secs), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (const f of fs) s += Math.sin((2 * Math.PI * f * i) / SR); b[i] = (s / fs.length) * decay(i, tau); }
  return b;
}
function place(buf: Float32Array, tSec: number, sig: Float32Array): void {
  const start = Math.floor(tSec * SR);
  for (let i = 0; i < sig.length && start + i < buf.length; i++) buf[start + i] += sig[i];
}

const TEXT = ["bpm 120", "beats 4", "steps 8", "scale A minor", "inst pad = preset supersaw", "", "[main]",
  "pad . . . . . . . ."].join("\n");
const models = (text: string) => {
  const ir = parseTrack(text, { source: true }).ir!;
  return { grid: deriveGridModel(ir, text), inspector: deriveInspectorModel(ir) };
};

describe("voiceToRows", () => {
  it("writes kick + hat rows from a voice buffer and parses clean", () => {
    const buf = new Float32Array(SR * 2); // one bar = 2 s; stepSec = 0.25 s
    place(buf, 0.03, tone(60));         // kick at step 0 (small lead-in so onset detector sees a rising edge)
    place(buf, 1.0, highs([9000, 12000])); // hat at step 4
    const wav = new Uint8Array(encodeWav(buf, SR));
    const { grid, inspector } = models(TEXT);
    const res = voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 0, startSec: 0 });
    if (!res.ok) throw new Error(`expected ok, got ${res.reason}`);
    const out = applyEdit(TEXT, res.edit);
    expect(out).toMatch(/^inst kick = preset kick808$/m);
    expect(out).toMatch(/^inst hat = preset hat808$/m);
    expect(out).toMatch(/^kick x \. \. \. \. \. \. \.$/m);
    expect(out).toMatch(/^hat \. \. \. \. x \. \. \.$/m);
    expect(parseTrack(out, { source: true }).errors).toEqual([]);
  });
  it("align 'downbeat' cancels count-in latency so a late take lands on-grid", () => {
    const buf = new Float32Array(SR * 2); // one bar = 2 s; stepSec = 0.25 s (steps 8)
    place(buf, 0.18, tone(60));            // kick started late — intended step 0, but 0.18 s ≈ step 0.72
    place(buf, 1.18, highs([9000, 12000])); // hat — intended step 4 (1.0 s), also 0.18 s late
    const wav = new Uint8Array(encodeWav(buf, SR));
    const { grid, inspector } = models(TEXT);
    // Without alignment the whole beat is shifted one step late.
    const drift = voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 0, startSec: 0 });
    if (!drift.ok) throw new Error(`expected ok, got ${drift.reason}`);
    expect(applyEdit(TEXT, drift.edit)).toMatch(/^kick \. x \. \. \. \. \. \.$/m);
    // With align 'downbeat' the first hit defines beat 1, so kick → step 0 and hat → step 4.
    const aligned = voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 0, startSec: 0, align: "downbeat" });
    if (!aligned.ok) throw new Error(`expected ok, got ${aligned.reason}`);
    const out = applyEdit(TEXT, aligned.edit);
    expect(out).toMatch(/^kick x \. \. \. \. \. \. \.$/m);
    expect(out).toMatch(/^hat \. \. \. \. x \. \. \.$/m);
  });
  it("reports no-hits when there are no detectable hits", () => {
    const wav = new Uint8Array(encodeWav(new Float32Array(SR), SR));
    const { grid, inspector } = models(TEXT);
    expect(voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 0, startSec: 0 }))
      .toEqual({ ok: false, reason: "no-hits" });
  });
  it("clamps a bad section index to the first section instead of failing", () => {
    const buf = new Float32Array(SR * 2); place(buf, 0.03, tone(60));
    const wav = new Uint8Array(encodeWav(buf, SR));
    const { grid, inspector } = models(TEXT);
    const res = voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 9, startSec: 0 });
    expect(res.ok).toBe(true); // section 9 doesn't exist -> clamps to section 0 (main)
  });
  it("reports no-section when the song has no sections at all", () => {
    const noSec = ["bpm 120", "beats 4", "steps 8", "inst pad = preset supersaw"].join("\n");
    const buf = new Float32Array(SR * 2); place(buf, 0.03, tone(60));
    const wav = new Uint8Array(encodeWav(buf, SR));
    const { grid, inspector } = models(noSec);
    expect(voiceToRows(noSec, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 0, startSec: 0 }))
      .toEqual({ ok: false, reason: "no-section" });
  });
  it("auto-bars: a ~2-bar buffer yields steps*2-length rows", () => {
    const buf = new Float32Array(SR * 4); // 2 bars = 4 s
    place(buf, 0.03, tone(60)); // small lead-in so onset detector sees a rising edge
    place(buf, 2.0, tone(60)); // start of bar 2
    const wav = new Uint8Array(encodeWav(buf, SR));
    const { grid, inspector } = models(TEXT);
    const res = voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 0, sectionIdx: 0, startSec: 0 });
    if (!res.ok) throw new Error(`expected ok, got ${res.reason}`);
    const out = applyEdit(TEXT, res.edit);
    expect(out).toMatch(/^kick x(?: \.){7} x(?: \.){7}$/m); // 16 cells: x + 7 rests + x + 7 rests
    expect(parseTrack(out, { source: true }).errors).toEqual([]);
  });
});
