import { describe, it, expect } from "vitest";
import { resolveProjectPacks } from "./projectPacks";

// Valid .sb project with one note layer pointing at "layer.track"
const PROJECT = `bpm 100
layer bells = "layer.track"
`;

// Valid .track that references sample pack "bells" via a quoted sample instrument
const LAYER = `bpm 100
steps 16
inst bells = sample "bells"
bells E5 . . . C5 . . . A4 . . . E5 . . .
`;

describe("resolveProjectPacks", () => {
  it("discovers referenced packs from note layers and reports missing ones", async () => {
    const files: Record<string, string> = { "layer.track": LAYER };
    const readText = async (rel: string) => files[rel] ?? null;   // pack manifest path → null (missing)
    const readBytes = async (): Promise<Uint8Array> => { throw new Error("missing"); };
    const { status } = await resolveProjectPacks(PROJECT, readText, readBytes, 44100);
    expect(status.find((s) => s.id === "bells")).toMatchObject({ id: "bells", ok: false });
  });
});
