import { describe, it, expect } from "vitest";
import { loadPack } from "./pack";
import { encodeWav } from "../engine/wav";
import { parsePack } from "../parser/pack";

const wav = (n: number, rate = 44100) => encodeWav(new Float32Array(n).fill(0.5), rate);

describe("loadPack", () => {
  it("decodes + assembles a single-zone instrument from an injected resolver", async () => {
    const { spec } = parsePack('sample k\nzone C1-C5 v0-127 "k.wav" root C3\namp adsr 0.01 0 1 0.05');
    const resolve = async (p: string) => { expect(p).toBe("k.wav"); return wav(100); };
    const inst = await loadPack(spec!, resolve, 44100);
    expect(inst.articulations[0].zones[0].takes).toHaveLength(1);
    expect(inst.articulations[0].zones[0].takes[0].length).toBe(100);
    expect(inst.amp).toEqual({ attack: 0.01, decay: 0, sustain: 1, release: 0.05 });
  });

  it("round-robin loads N takes (file, file.2, ...)", async () => {
    const { spec } = parsePack('sample k\nzone C1-C5 v0-127 "k.wav" root C3 rr 2');
    const seen: string[] = [];
    const resolve = async (p: string) => { seen.push(p); return wav(50); };
    const inst = await loadPack(spec!, resolve, 44100);
    expect(inst.articulations[0].zones[0].takes).toHaveLength(2);
    expect(seen).toEqual(["k.wav", "k.2.wav"]); // round-robin take naming convention
  });
});
