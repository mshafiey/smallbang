import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { ffmpegRecordArgs, recordMic } from "./record";

const tail = (a: string[]) => a.slice(-9);
const TAIL = ["-t", "3", "-ac", "1", "-ar", "44100", "-f", "wav", "pipe:1"];

describe("ffmpegRecordArgs", () => {
  it("windows uses dshow with the default device", () => {
    const a = ffmpegRecordArgs("win32", { seconds: 3 });
    expect(a.slice(0, 4)).toEqual(["-f", "dshow", "-i", "audio=default"]);
    expect(tail(a)).toEqual(TAIL);
  });
  it("macos uses avfoundation", () => {
    const a = ffmpegRecordArgs("darwin", { seconds: 3 });
    expect(a.slice(0, 4)).toEqual(["-f", "avfoundation", "-i", ":default"]);
    expect(tail(a)).toEqual(TAIL);
  });
  it("linux uses alsa", () => {
    const a = ffmpegRecordArgs("linux", { seconds: 3 });
    expect(a.slice(0, 4)).toEqual(["-f", "alsa", "-i", "default"]);
    expect(tail(a)).toEqual(TAIL);
  });
  it("interpolates a device override", () => {
    expect(ffmpegRecordArgs("win32", { seconds: 2, device: "Microphone (USB)" }))
      .toContain("audio=Microphone (USB)");
    expect(ffmpegRecordArgs("darwin", { seconds: 2, device: "1" })).toContain(":1");
    expect(ffmpegRecordArgs("linux", { seconds: 2, device: "hw:1" })).toContain("hw:1");
  });
});

function fakeChild() {
  const child: any = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

describe("recordMic", () => {
  it("concatenates stdout chunks into one WAV buffer on clean exit", async () => {
    const child = fakeChild();
    const spawnFn = vi.fn(() => child) as any;
    const p = recordMic("ffmpeg", { seconds: 1 }, spawnFn);
    child.stdout.emit("data", Buffer.from([1, 2, 3]));
    child.stdout.emit("data", Buffer.from([4, 5]));
    child.emit("close", 0);
    const out = await p;
    expect(Array.from(out)).toEqual([1, 2, 3, 4, 5]);
    expect(spawnFn).toHaveBeenCalledWith("ffmpeg", expect.arrayContaining(["pipe:1"]), expect.anything());
  });

  it("rejects with the stderr tail on a nonzero exit", async () => {
    const child = fakeChild();
    const spawnFn = vi.fn(() => child) as any;
    const p = recordMic("ffmpeg", { seconds: 1 }, spawnFn);
    child.stderr.emit("data", Buffer.from("Unknown input device 'default'"));
    child.emit("close", 1);
    await expect(p).rejects.toThrow(/Unknown input device/);
  });

  it("rejects when the process cannot spawn", async () => {
    const child = fakeChild();
    const spawnFn = vi.fn(() => child) as any;
    const p = recordMic("ffmpeg", { seconds: 1 }, spawnFn);
    child.emit("error", new Error("ENOENT"));
    await expect(p).rejects.toThrow(/ENOENT/);
  });
});
