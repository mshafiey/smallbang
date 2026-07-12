import { describe, it, expect } from "vitest";
import { validateSongName } from "./newSongCore";

describe("validateSongName", () => {
  const none = () => false;
  it("accepts simple names", () => {
    expect(validateSongName("mysong", none)).toBeNull();
    expect(validateSongName("beat-2", none)).toBeNull();
  });
  it("rejects empty, dotted, spaced and path-y names", () => {
    expect(validateSongName("", none)).not.toBeNull();
    expect(validateSongName("a b", none)).not.toBeNull();
    expect(validateSongName("a.track", none)).not.toBeNull();
    expect(validateSongName("../up", none)).not.toBeNull();
  });
  it("rejects an existing file", () => {
    expect(validateSongName("taken", (f) => f === "taken.track")).toMatch(/exists/);
  });
});
