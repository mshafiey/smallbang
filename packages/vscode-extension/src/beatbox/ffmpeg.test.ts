import { describe, it, expect, vi } from "vitest";
import { findFfmpeg, ffmpegProbeArgs, installHint } from "./ffmpeg";

describe("ffmpeg detection", () => {
  it("probe args are just -version", () => {
    expect(ffmpegProbeArgs()).toEqual(["-version"]);
  });

  it("install hint names a concrete installer and a URL", () => {
    const h = installHint();
    expect(h.message).toMatch(/winget install ffmpeg/i);
    expect(h.message).toMatch(/smallbang\.beatbox\.ffmpegPath/);
    expect(h.url).toMatch(/^https?:\/\//);
  });

  it("returns a configured path that probes OK, without touching PATH", async () => {
    const run = vi.fn(async (cmd: string) => cmd === "C:/tools/ffmpeg.exe");
    const got = await findFfmpeg({ ffmpegPath: "C:/tools/ffmpeg.exe" }, run);
    expect(got).toBe("C:/tools/ffmpeg.exe");
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("C:/tools/ffmpeg.exe", ["-version"]);
  });

  it("falls back to PATH when the configured path fails to probe", async () => {
    const run = vi.fn(async (cmd: string) => cmd === "ffmpeg"); // configured path fails, PATH ffmpeg works
    const got = await findFfmpeg({ ffmpegPath: "C:/bad/ffmpeg.exe" }, run);
    expect(got).toBe("ffmpeg");
    expect(run).toHaveBeenCalledWith("C:/bad/ffmpeg.exe", ["-version"]);
    expect(run).toHaveBeenCalledWith("ffmpeg", ["-version"]);
  });

  it("probes PATH ffmpeg when no path is configured", async () => {
    const run = vi.fn(async (cmd: string) => cmd === "ffmpeg");
    expect(await findFfmpeg({}, run)).toBe("ffmpeg");
    expect(run).toHaveBeenCalledWith("ffmpeg", ["-version"]);
  });

  it("returns null when nothing probes (never downloads)", async () => {
    const run = vi.fn(async () => false);
    expect(await findFfmpeg({ ffmpegPath: "C:/bad/ffmpeg.exe" }, run)).toBeNull();
    expect(await findFfmpeg({}, run)).toBeNull();
  });
});
