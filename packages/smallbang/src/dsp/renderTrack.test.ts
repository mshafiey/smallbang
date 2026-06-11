import { describe, it, expect } from "vitest";
import { renderTrackToWav } from "./renderTrack";

const SONG = `bpm 120
steps 4
[a x1]
kick x.x.
`;

describe("renderTrackToWav", () => {
  it("renders text to a valid WAV byte array", async () => {
    const bytes = await renderTrackToWav(SONG);
    expect(bytes).toBeInstanceOf(Uint8Array);
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3))).toBe("RIFF");
  });

  it("surfaces a resolve/parse failure by throwing", async () => {
    await expect(renderTrackToWav(`use "missing"\n${SONG}`)).rejects.toThrow();
  });
});
