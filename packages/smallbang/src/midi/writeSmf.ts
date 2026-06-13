import type { Smf, RawEvent } from "./types";
function vlq(n: number): number[] {
  const out = [n & 0x7f]; n >>= 7;
  while (n > 0) { out.unshift((n & 0x7f) | 0x80); n >>= 7; }
  return out;
}
function str(s: string): number[] { return [...s].map((c) => c.charCodeAt(0)); }
function eventBytes(e: RawEvent): number[] {
  switch (e.type) {
    case "noteOn": return [0x90 | e.channel, e.note, e.velocity];
    case "noteOff": return [0x80 | e.channel, e.note, e.velocity];
    case "cc": return [0xb0 | e.channel, e.controller, e.value];
    case "pitchBend": return [0xe0 | e.channel, e.value14 & 0x7f, (e.value14 >> 7) & 0x7f];
    case "program": return [0xc0 | e.channel, e.program];
    case "channelPressure": return [0xd0 | e.channel, e.value];
    case "polyPressure": return [0xa0 | e.channel, e.note, e.value];
    case "tempo": return [0xff, 0x51, 0x03, (e.usPerQuarter >> 16) & 0xff, (e.usPerQuarter >> 8) & 0xff, e.usPerQuarter & 0xff];
    case "timeSig": { const d = Math.round(Math.log2(e.denominator)); return [0xff, 0x58, 0x04, e.numerator, d, 24, 8]; }
    case "keySig": return [0xff, 0x59, 0x02, e.sf & 0xff, e.mi];
    case "trackName": return [0xff, 0x03, ...vlq(e.text.length), ...str(e.text)];
    case "marker": return [0xff, 0x06, ...vlq(e.text.length), ...str(e.text)];
    case "lyric": return [0xff, 0x05, ...vlq(e.text.length), ...str(e.text)];
    case "sysex": return [0xf0, ...vlq(e.data.length), ...e.data];
    case "endOfTrack": return [0xff, 0x2f, 0x00];
  }
}
function chunk(id: string, body: number[]): number[] {
  const len = body.length;
  return [...str(id), (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff, ...body];
}
export function writeSmf(smf: Smf): Uint8Array {
  const head = chunk("MThd", [0, smf.format, (smf.tracks.length >> 8) & 0xff, smf.tracks.length & 0xff, (smf.ppqn >> 8) & 0xff, smf.ppqn & 0xff]);
  const trackChunks = smf.tracks.flatMap((evs) => {
    const sorted = [...evs].sort((a, b) => a.tick - b.tick);
    let last = 0; const body: number[] = [];
    for (const e of sorted) { body.push(...vlq(e.tick - last), ...eventBytes(e)); last = e.tick; }
    if (!sorted.some((e) => e.type === "endOfTrack")) body.push(...vlq(0), 0xff, 0x2f, 0x00);
    return chunk("MTrk", body);
  });
  return new Uint8Array([...head, ...trackChunks]);
}
