import type { Smf, RawEvent } from "./types";
export function parseSmf(input: ArrayBuffer | Uint8Array): Smf {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let p = 0;
  const u32 = (): number => ((bytes[p++] << 24) | (bytes[p++] << 16) | (bytes[p++] << 8) | bytes[p++]) >>> 0;
  const u16 = (): number => (bytes[p++] << 8) | bytes[p++];
  const tag = (): string => String.fromCharCode(bytes[p++], bytes[p++], bytes[p++], bytes[p++]);
  if (tag() !== "MThd") throw new Error("parseSmf: not an SMF (missing MThd)");
  u32(); // header length (6)
  const format = u16() as 0 | 1 | 2;
  const ntracks = u16();
  const division = u16();
  if (division & 0x8000) throw new Error("parseSmf: SMPTE division not supported");
  const ppqn = division;
  const tracks: RawEvent[][] = [];
  for (let t = 0; t < ntracks; t++) {
    if (tag() !== "MTrk") throw new Error("parseSmf: expected MTrk");
    const len = u32();
    const end = p + len;
    const evs: RawEvent[] = [];
    let tick = 0; let status = 0;
    const vlq = (): number => { let v = 0, b: number; do { b = bytes[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    while (p < end) {
      tick += vlq();
      let b = bytes[p];
      if (b & 0x80) { status = b; p++; } // new status, else running status reuses `status`
      const type = status & 0xf0; const channel = status & 0x0f;
      if (type === 0x90) { const note = bytes[p++], vel = bytes[p++]; evs.push(vel > 0 ? { tick, type: "noteOn", channel, note, velocity: vel } : { tick, type: "noteOff", channel, note, velocity: 0 }); }
      else if (type === 0x80) { const note = bytes[p++], vel = bytes[p++]; evs.push({ tick, type: "noteOff", channel, note, velocity: vel }); }
      else if (type === 0xa0) { const note = bytes[p++], v = bytes[p++]; evs.push({ tick, type: "polyPressure", channel, note, value: v }); }
      else if (type === 0xb0) { const c = bytes[p++], v = bytes[p++]; evs.push({ tick, type: "cc", channel, controller: c, value: v }); }
      else if (type === 0xc0) { const pr = bytes[p++]; evs.push({ tick, type: "program", channel, program: pr }); }
      else if (type === 0xd0) { const v = bytes[p++]; evs.push({ tick, type: "channelPressure", channel, value: v }); }
      else if (type === 0xe0) { const lo = bytes[p++], hi = bytes[p++]; evs.push({ tick, type: "pitchBend", channel, value14: (hi << 7) | lo }); }
      else if (status === 0xff) {
        const meta = bytes[p++]; const mlen = vlq();
        const data = bytes.subarray(p, p + mlen); p += mlen;
        const text = String.fromCharCode(...data);
        if (meta === 0x51) evs.push({ tick, type: "tempo", usPerQuarter: (data[0] << 16) | (data[1] << 8) | data[2] });
        else if (meta === 0x58) evs.push({ tick, type: "timeSig", numerator: data[0], denominator: 2 ** data[1] });
        else if (meta === 0x59) evs.push({ tick, type: "keySig", sf: (data[0] << 24) >> 24, mi: data[1] });
        else if (meta === 0x03) evs.push({ tick, type: "trackName", text });
        else if (meta === 0x06) evs.push({ tick, type: "marker", text });
        else if (meta === 0x05) evs.push({ tick, type: "lyric", text });
        else if (meta === 0x2f) evs.push({ tick, type: "endOfTrack" });
        // other meta: skipped
        status = 0; // system messages cancel running status (MIDI spec)
      } else if (status === 0xf0 || status === 0xf7) { const slen = vlq(); evs.push({ tick, type: "sysex", data: [...bytes.subarray(p, p + slen)] }); p += slen; status = 0; /* system messages cancel running status */ }
      // System common / real-time bytes are illegal in SMF, but harden against
      // malformed uploads by skipping the correct number of trailing data bytes.
      else if (status === 0xf2) { p += 2; } // Song Position Pointer: 2 data bytes
      else if (status === 0xf1 || status === 0xf3) { p += 1; } // MTC quarter frame / Song Select: 1 data byte
      else if (status === 0xf6 || (status >= 0xf8 && status <= 0xfe)) { /* Tune Request / real-time: 0 data bytes */ }
      else { p++; } // unknown: skip one byte defensively
    }
    p = end;
    tracks.push(evs);
  }
  return { format, ppqn, tracks };
}
