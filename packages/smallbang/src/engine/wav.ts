function clamp16(s: number): number {
  if (s > 1) s = 1; else if (s < -1) s = -1;
  return s < 0 ? s * 0x8000 : s * 0x7fff;
}

// 16-bit PCM WAV encoder. Mono: pass Float32Array. Stereo: pass [L, R] tuple (interleaved LRLR).
// Pure (ArrayBuffer/DataView) — runs in Node and the browser.
export function encodeWav(samples: Float32Array | [Float32Array, Float32Array], sampleRate: number): ArrayBuffer {
  const stereo = Array.isArray(samples);
  const channels = stereo ? 2 : 1;
  const L = stereo ? (samples as [Float32Array, Float32Array])[0] : (samples as Float32Array);
  const R = stereo ? (samples as [Float32Array, Float32Array])[1] : (samples as Float32Array);
  const n = L.length;
  const dataBytes = n * channels * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true); // byte rate
  view.setUint16(32, channels * 2, true);              // block align
  view.setUint16(34, 16, true);                        // bits per sample
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  let off = 44;
  for (let i = 0; i < n; i++) {
    view.setInt16(off, clamp16(L[i]), true);
    off += 2;
    if (stereo) { view.setInt16(off, clamp16(R[i]), true); off += 2; }
  }
  return buffer;
}

// Decode a 16-bit PCM WAV (mono, or downmixed to mono) into normalized samples.
// Complements encodeWav so consumers can load their own .wav files in any runtime.
// Scans chunks so files with extra metadata (LIST/fact/bext) or an extended fmt chunk decode.
export function decodeWav(input: ArrayBuffer | Uint8Array): { samples: Float32Array; sampleRate: number } {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkId = (o: number): string =>
    String.fromCharCode(view.getUint8(o), view.getUint8(o + 1), view.getUint8(o + 2), view.getUint8(o + 3));

  let channels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataOff = -1;
  let dataLen = 0;

  let off = 12; // skip RIFF / size / WAVE
  while (off + 8 <= bytes.byteLength) {
    const id = chunkId(off);
    const size = view.getUint32(off + 4, true);
    const body = off + 8;
    if (id === "fmt ") {
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bitsPerSample = view.getUint16(body + 14, true);
    } else if (id === "data") {
      dataOff = body;
      // A WAV streamed to a non-seekable sink (e.g. ffmpeg `-f wav pipe:1`) can't backfill the data
      // chunk size, so it writes a placeholder (0 or 0xFFFFFFFF). Trusting it would over-allocate
      // (Float32Array of ~2 billion → "Array buffer allocation failed") or read nothing — fall back
      // to the bytes actually present when the declared size is zero or impossibly large.
      const avail = bytes.byteLength - body;
      dataLen = size === 0 || size > avail ? avail : size;
      break;
    }
    off = body + size + (size & 1); // chunks are word-aligned
  }

  if (dataOff < 0) throw new Error("decodeWav: no data chunk found");
  if (bitsPerSample !== 16) throw new Error(`decodeWav: only 16-bit PCM is supported (got ${bitsPerSample})`);
  const ch = Math.max(1, channels);
  const frames = Math.floor(dataLen / 2 / ch);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < ch; c++) sum += view.getInt16(dataOff + (i * ch + c) * 2, true);
    out[i] = sum / ch / 32768;
  }
  return { samples: out, sampleRate };
}
