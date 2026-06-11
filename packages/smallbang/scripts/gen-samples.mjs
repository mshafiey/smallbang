// Procedurally synthesize four one-shot drum WAVs into public/samples/.
// These are genuine audio files (16-bit mono PCM) exercising the sample pipeline;
// swap in real recordings later by replacing the files.
import { writeFileSync, mkdirSync } from "node:fs";

const SR = 44100;

function wav(samples) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE((s * 32767) | 0, 44 + i * 2);
  }
  return buf;
}

function render(dur, fn) {
  const n = Math.floor(SR * dur);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = fn(i / SR);
  return a;
}

const kick = render(0.35, (t) => {
  const f = 120 * Math.pow(50 / 120, t / 0.1);
  return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 18);
});

const snare = render(0.2, (t) => {
  const env = Math.exp(-t * 22);
  const noise = Math.random() * 2 - 1;
  const tone = Math.sin(2 * Math.PI * 180 * t);
  return (noise * 0.7 + tone * 0.3) * env;
});

const hat = render(0.05, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 120) * 0.6);

const clap = render(0.18, (t) => {
  const reps = [0, 0.015, 0.03];
  let amp = 0;
  for (const r of reps) if (t >= r) amp = Math.exp(-(t - r) * 40);
  return (Math.random() * 2 - 1) * amp * 0.7;
});

mkdirSync("public/samples", { recursive: true });
writeFileSync("public/samples/808kick.wav", wav(kick));
writeFileSync("public/samples/808snare.wav", wav(snare));
writeFileSync("public/samples/808hat.wav", wav(hat));
writeFileSync("public/samples/808clap.wav", wav(clap));
console.log("generated 4 samples in public/samples/");
