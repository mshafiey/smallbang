import { describe, it, expect } from "vitest";
import { encodeWav, decodeWav } from "./wav";

// Overwrite the "data" chunk's size field (simulating a WAV muxed to a non-seekable pipe).
function patchDataSize(buf: Uint8Array, value: number): Uint8Array {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = 12;
  while (off + 8 <= buf.byteLength) {
    const id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));
    const size = v.getUint32(off + 4, true);
    if (id === "data") { v.setUint32(off + 4, value >>> 0, true); return buf; }
    off = off + 8 + size + (size & 1);
  }
  throw new Error("no data chunk");
}

function str(view: DataView, off: number, len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(off + i));
  return s;
}

describe("encodeWav", () => {
  it("writes a valid 16-bit mono PCM header", () => {
    const buf = encodeWav(new Float32Array([0, 0.5, -0.5]), 44100);
    const v = new DataView(buf);
    expect(str(v, 0, 4)).toBe("RIFF");
    expect(str(v, 8, 4)).toBe("WAVE");
    expect(str(v, 12, 4)).toBe("fmt ");
    expect(v.getUint16(20, true)).toBe(1);      // PCM
    expect(v.getUint16(22, true)).toBe(1);      // mono
    expect(v.getUint32(24, true)).toBe(44100);  // sample rate
    expect(v.getUint16(34, true)).toBe(16);     // bits per sample
    expect(str(v, 36, 4)).toBe("data");
    expect(v.getUint32(40, true)).toBe(3 * 2);  // data chunk bytes
    expect(buf.byteLength).toBe(44 + 3 * 2);
  });

  it("encodes sample values to little-endian int16", () => {
    const v = new DataView(encodeWav(new Float32Array([1, -1, 0]), 8000));
    expect(v.getInt16(44, true)).toBe(32767);
    expect(v.getInt16(46, true)).toBe(-32768);
    expect(v.getInt16(48, true)).toBe(0);
  });

  it("clamps out-of-range samples", () => {
    const v = new DataView(encodeWav(new Float32Array([2, -2]), 8000));
    expect(v.getInt16(44, true)).toBe(32767);
    expect(v.getInt16(46, true)).toBe(-32768);
  });

  it("writes a valid stereo header for a [L,R] tuple", () => {
    const L = new Float32Array([1, 0]);
    const R = new Float32Array([0, -1]);
    const buf = encodeWav([L, R], 44100);
    const v = new DataView(buf);
    expect(v.getUint16(22, true)).toBe(2);           // channels = 2
    expect(v.getUint32(28, true)).toBe(44100 * 4);   // byte rate
    expect(v.getUint16(32, true)).toBe(4);           // block align
    expect(v.getUint32(40, true)).toBe(2 * 2 * 2);  // data bytes (2 frames × 2 ch × 2 bytes)
    expect(buf.byteLength).toBe(44 + 2 * 4);
  });

  it("interleaves L and R channels", () => {
    const L = new Float32Array([1, 0]);
    const R = new Float32Array([0, -1]);
    const v = new DataView(encodeWav([L, R], 44100));
    expect(v.getInt16(44, true)).toBe(32767);   // L[0]
    expect(v.getInt16(46, true)).toBe(0);        // R[0]
    expect(v.getInt16(48, true)).toBe(0);        // L[1]
    expect(v.getInt16(50, true)).toBe(-32768);  // R[1]
  });
});

describe("decodeWav with a bogus (streamed) data size", () => {
  it("recovers samples when the data size is a 0xFFFFFFFF placeholder (piped WAV)", () => {
    const wav = new Uint8Array(encodeWav(new Float32Array([0.1, -0.2, 0.3, -0.4, 0.5]), 44100));
    patchDataSize(wav, 0xffffffff);
    const { samples, sampleRate } = decodeWav(wav);
    expect(sampleRate).toBe(44100);
    expect(samples.length).toBe(5); // uses bytes present, not the ~4GB the header claims
  });
  it("recovers samples when the data size is written as 0", () => {
    const wav = new Uint8Array(encodeWav(new Float32Array([0.1, 0.2, 0.3]), 44100));
    patchDataSize(wav, 0);
    expect(decodeWav(wav).samples.length).toBe(3);
  });
  it("still honours a correct data size (unchanged for valid files)", () => {
    const wav = new Uint8Array(encodeWav(new Float32Array([0.1, 0.2, 0.3, 0.4]), 22050));
    const { samples, sampleRate } = decodeWav(wav);
    expect(sampleRate).toBe(22050);
    expect(samples.length).toBe(4);
  });
});
