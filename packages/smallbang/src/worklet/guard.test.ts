import { describe, it, expect } from "vitest";
import { nextGuard } from "./guard";

describe("nextGuard", () => {
  it("owed fade-in defers a queued swap by one block", () => {
    expect(nextGuard({ owesFadeIn: true, pendingSwap: true, pendingSeek: false })).toBe("fadein");
  });
  it("owed fade-in defers a queued seek", () => {
    expect(nextGuard({ owesFadeIn: true, pendingSwap: false, pendingSeek: true })).toBe("fadein");
  });
  it("swap beats seek when no fade-in owed", () => {
    expect(nextGuard({ owesFadeIn: false, pendingSwap: true, pendingSeek: true })).toBe("swap");
  });
  it("seek when only seek pending", () => {
    expect(nextGuard({ owesFadeIn: false, pendingSwap: false, pendingSeek: true })).toBe("seek");
  });
  it("none when idle", () => {
    expect(nextGuard({ owesFadeIn: false, pendingSwap: false, pendingSeek: false })).toBe("none");
  });
  it("owed fade-in with no queued work defers to the normal render path (none)", () => {
    expect(nextGuard({ owesFadeIn: true, pendingSwap: false, pendingSeek: false })).toBe("none");
  });
});
