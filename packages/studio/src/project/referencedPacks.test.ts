import { describe, it, expect } from "vitest";
import { referencedPacks } from "./referencedPacks";

describe("referencedPacks", () => {
  it("returns quoted sample-pack names used by instruments", () => {
    const text = `steps 4\ninst v = sample "violin"\ninst c = sample "choir"\nv  A4 . . .\n`;
    expect(referencedPacks(text).sort()).toEqual(["choir", "violin"]);
  });
  it("ignores synths, presets, and single-clip samples", () => {
    const text = `steps 4\ninst s = saw\ninst p = preset reese\ninst k = sample 808kick\nk x...\n`;
    expect(referencedPacks(text)).toEqual([]);
  });
  it("dedupes repeated packs and returns [] for unparseable text", () => {
    expect(referencedPacks(`steps 4\ninst a = sample "violin"\ninst b = sample "violin"\na A4 . . .\n`)).toEqual(["violin"]);
    expect(referencedPacks("???not a track???")).toEqual([]);
  });
});
