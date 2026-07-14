// Record the OS microphone to a mono 44.1 kHz WAV buffer via ffmpeg. The arg builder is pure
// (unit-tested per platform); recordMic spawns ffmpeg with an injectable spawn fn so the collect/
// error paths are testable without a real mic. No vscode import.
import { spawn as realSpawn } from "node:child_process";

export type Platform = "win32" | "darwin" | "linux";
export interface RecordOpts { seconds: number; device?: string }
export type SpawnFn = typeof realSpawn;

// Platform capture input + a fixed mono/44.1k WAV-to-stdout tail. Windows dshow needs the device
// name as `audio=<name>`; avfoundation addresses inputs as `:<index-or-name>`; alsa takes a device
// string directly. "default" is the system mic on each.
export function ffmpegRecordArgs(platform: Platform, opts: RecordOpts): string[] {
  const dev = opts.device?.trim() || "default";
  const input =
    platform === "win32" ? ["-f", "dshow", "-i", `audio=${dev}`]
    : platform === "darwin" ? ["-f", "avfoundation", "-i", `:${dev}`]
    : ["-f", "alsa", "-i", dev];
  return [...input, "-t", String(opts.seconds), "-ac", "1", "-ar", "44100", "-f", "wav", "pipe:1"];
}

export function recordMic(ffmpegPath: string, opts: RecordOpts, spawnFn: SpawnFn = realSpawn): Promise<Uint8Array> {
  const args = ffmpegRecordArgs(process.platform as Platform, opts);
  return new Promise<Uint8Array>((resolve, reject) => {
    const child = spawnFn(ffmpegPath, args, { windowsHide: true });
    const chunks: Buffer[] = [];
    let err = "";
    child.stdout?.on("data", (d: Buffer) => chunks.push(Buffer.from(d)));
    child.stderr?.on("data", (d: Buffer) => { err += d.toString(); if (err.length > 4000) err = err.slice(-4000); });
    child.on("error", (e: Error) => reject(new Error(`could not start ffmpeg: ${e.message}`)));
    child.on("close", (code: number | null) => {
      if (code === 0) { resolve(new Uint8Array(Buffer.concat(chunks))); return; }
      const tailMsg = err.trim().split(/\r?\n/).slice(-3).join(" ").trim();
      reject(new Error(`ffmpeg recording failed (exit ${code})${tailMsg ? `: ${tailMsg}` : ""}`));
    });
  });
}
