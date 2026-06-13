import { describe, it, expect } from "vitest";
import { parseSmf } from "./parseSmf";
import { writeSmf } from "./writeSmf";

describe("parseSmf round-trips writeSmf", () => {
  it("parses a format-0 file with one note + tempo", () => {
    // Build bytes with writeSmf, then parse them back.
    const bytes = writeSmf({
      format: 0, ppqn: 480,
      tracks: [[
        { tick: 0, type: "tempo", usPerQuarter: 500000 },          // 120 bpm
        { tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 100 },
        { tick: 480, type: "noteOff", channel: 0, note: 60, velocity: 0 },
        { tick: 480, type: "endOfTrack" },
      ]],
    });
    const smf = parseSmf(bytes);
    expect(smf.format).toBe(0);
    expect(smf.ppqn).toBe(480);
    expect(smf.tracks[0]).toContainEqual({ tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 100 });
    expect(smf.tracks[0]).toContainEqual({ tick: 480, type: "noteOff", channel: 0, note: 60, velocity: 0 });
    expect(smf.tracks[0]).toContainEqual({ tick: 0, type: "tempo", usPerQuarter: 500000 });
  });

  it("handles repeated status byte (writeSmf emits full status per event)", () => {
    const bytes = writeSmf({ format: 0, ppqn: 96, tracks: [[
      { tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 80 },
      { tick: 0, type: "noteOn", channel: 0, note: 64, velocity: 80 },
      { tick: 96, type: "noteOff", channel: 0, note: 60, velocity: 0 },
      { tick: 96, type: "noteOff", channel: 0, note: 64, velocity: 0 },
      { tick: 96, type: "endOfTrack" },
    ]] });
    const smf = parseSmf(bytes);
    const ons = smf.tracks[0].filter((e) => e.type === "noteOn");
    expect(ons).toHaveLength(2);
  });

  it("parses genuine running status (status byte omitted on second note event)", () => {
    // Hand-crafted raw SMF bytes. The second 0x3E note-on omits its 0x90 status
    // byte and relies on running status, which writeSmf never emits.
    const trackBody = [
      0x00, 0x90, 0x3c, 0x50, // tick 0: noteOn ch0 note 0x3C vel 0x50
      0x00, 0x3e, 0x50,       // tick 0: running status -> noteOn note 0x3E vel 0x50
      0x60, 0x80, 0x3c, 0x00, // tick 96: noteOff note 0x3C
      0x00, 0x3e, 0x00,       // tick 0: running status -> noteOff note 0x3E
      0x00, 0xff, 0x2f, 0x00, // endOfTrack
    ];
    const len = trackBody.length;
    const bytes = new Uint8Array([
      // MThd: format 0, 1 track, ppqn 96
      0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x00, 0x60,
      // MTrk + 4-byte big-endian length
      0x4d, 0x54, 0x72, 0x6b,
      (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff,
      ...trackBody,
    ]);
    const smf = parseSmf(bytes);
    const ons = smf.tracks[0].filter((e) => e.type === "noteOn");
    expect(ons).toHaveLength(2);
    expect(ons.map((e) => (e as { note: number }).note)).toEqual([0x3c, 0x3e]);
  });
});
