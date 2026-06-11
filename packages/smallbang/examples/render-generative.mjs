import { readFileSync, writeFileSync } from "fs";
import { parseTrack, resolveSong, renderSongToWav } from "../dist/index.js";

const src = readFileSync(new URL("./generative-engine.track", import.meta.url), "utf8");
const { ir, errors } = parseTrack(src);

if (errors.length) {
  console.error("Parse errors:");
  for (const e of errors) console.error(`  line ${e.line}: ${e.message}`);
  process.exit(1);
}

console.log("Parse OK. Rendering...");
const sampleRate = 44100;
const wav = renderSongToWav(ir, { sampleRate });
const out = new URL("./generative-engine.wav", import.meta.url);
writeFileSync(out, wav);
console.log(`Written ${wav.byteLength} bytes → ${out.pathname}`);

// ── Listen-check proxy: peak / RMS + arrangement-length assertion ──────
// WAV layout: 44-byte header, then interleaved stereo int16 PCM.
const HEADER = 44;
const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
const channels = 2;
const sampleCount = (wav.byteLength - HEADER) / 2; // total int16 samples (both channels)
const frames = sampleCount / channels;

let peak = 0;
let sumSq = 0;
for (let i = 0; i < sampleCount; i++) {
  const s = view.getInt16(HEADER + i * 2, true) / 32768;
  const a = Math.abs(s);
  if (a > peak) peak = a;
  sumSq += s * s;
}
const rms = Math.sqrt(sumSq / sampleCount);
console.log(`Peak ${peak.toFixed(3)}  RMS ${rms.toFixed(4)}  (${frames} stereo frames, ${(frames / sampleRate).toFixed(2)} s)`);

if (peak < 0.01) {
  console.error("FAIL: render is effectively silent (peak < 0.01)");
  process.exit(1);
}

// Expected arranged bar count from the IR: sum of each arranged section's repeat.
const byName = Object.fromEntries(ir.sections.map((s) => [s.name, s]));
const arrangedBars = ir.arrange.reduce((n, name) => n + (byName[name]?.repeat ?? 0), 0);
const stepDur = (60 / ir.bpm) * (ir.beats / ir.steps);
const expectedBodySec = arrangedBars * ir.steps * stepDur;
const actualSec = frames / sampleRate;

console.log(
  `Arranged ${arrangedBars} bars → body ${expectedBodySec.toFixed(2)} s; ` +
    `rendered ${actualSec.toFixed(2)} s (incl. release tail).`,
);

// The offline renderer plays the arrangement ONCE plus a short release tail,
// so the rendered length must be at least the body and not wildly longer.
if (actualSec < expectedBodySec - 0.05) {
  console.error(
    `FAIL: rendered ${actualSec.toFixed(2)} s is shorter than the arrangement body ${expectedBodySec.toFixed(2)} s`,
  );
  process.exit(1);
}
if (actualSec > expectedBodySec + 6) {
  console.error(
    `FAIL: rendered ${actualSec.toFixed(2)} s is far longer than body+tail (${expectedBodySec.toFixed(2)} s + 6 s)`,
  );
  process.exit(1);
}

console.log("OK: non-silent and length matches the arrangement (body + release tail).");
