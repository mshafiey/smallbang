import { describe, it, expect } from "vitest";
import { parseTrack, encodeWav } from "smallbang";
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
    const edit = voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 0, startSec: 0 })!;
    const out = applyEdit(TEXT, edit);
    expect(out).toMatch(/^inst kick = preset kick808$/m);
    expect(out).toMatch(/^inst hat = preset hat808$/m);
    expect(out).toMatch(/^kick x \. \. \. \. \. \. \.$/m);
    expect(out).toMatch(/^hat \. \. \. \. x \. \. \.$/m);
    expect(parseTrack(out, { source: true }).errors).toEqual([]);
  });
  it("returns null when there are no detectable hits", () => {
    const wav = new Uint8Array(encodeWav(new Float32Array(SR), SR));
    const { grid, inspector } = models(TEXT);
    expect(voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 0, startSec: 0 })).toBeNull();
  });
  it("null on a bad section index", () => {
    const buf = new Float32Array(SR); place(buf, 0.0, tone(60));
    const wav = new Uint8Array(encodeWav(buf, SR));
    const { grid, inspector } = models(TEXT);
    expect(voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 1, sectionIdx: 9, startSec: 0 })).toBeNull();
  });
  it("auto-bars: a ~2-bar buffer yields steps*2-length rows", () => {
    const buf = new Float32Array(SR * 4); // 2 bars = 4 s
    place(buf, 0.03, tone(60)); // small lead-in so onset detector sees a rising edge
    place(buf, 2.0, tone(60)); // start of bar 2
    const wav = new Uint8Array(encodeWav(buf, SR));
    const { grid, inspector } = models(TEXT);
    const edit = voiceToRows(TEXT, wav, grid, inspector, { bpm: 120, beats: 4, steps: 8, bars: 0, sectionIdx: 0, startSec: 0 })!;
    const out = applyEdit(TEXT, edit);
    expect(out).toMatch(/^kick x(?: \.){7} x(?: \.){7}$/m); // 16 cells: x + 7 rests + x + 7 rests
    expect(parseTrack(out, { source: true }).errors).toEqual([]);
  });
});
