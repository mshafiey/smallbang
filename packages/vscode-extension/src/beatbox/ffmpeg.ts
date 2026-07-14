// ffmpeg detection for the beatbox mic recorder. DETECT ONLY — this module never downloads or
// bundles a binary: it resolves an ffmpeg command (a configured path or `ffmpeg` on PATH) and,
// when nothing works, the caller shows an install hint and aborts. No vscode import here so the
// resolution logic is unit-testable with an injected Runner (mirrors ai/providers.ts).
import { spawn } from "node:child_process";

export interface FfmpegCfg { ffmpegPath?: string }

// A probe: resolves true iff `cmd args` runs and exits 0. Injected in tests; the default spawns.
export type Runner = (cmd: string, args: string[]) => Promise<boolean>;

export function ffmpegProbeArgs(): string[] {
  return ["-version"];
}

// The one place the "missing tool → ask the user to install it, never fetch it" rule is worded.
export function installHint(): { message: string; url: string } {
  return {
    message:
      "ffmpeg is required to record — install it (e.g. `winget install ffmpeg`, or `brew install ffmpeg`) " +
      "or set `smallbang.beatbox.ffmpegPath` to your ffmpeg binary, then try again.",
    url: "https://ffmpeg.org/download.html",
  };
}

const defaultRun: Runner = (cmd, args) =>
  new Promise<boolean>((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true });
    } catch {
      resolve(false);
      return;
    }
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });

// Resolve an ffmpeg command: a configured path (verified) first, else `ffmpeg` on PATH. Returns the
// usable command string, or null when neither probes. Never downloads.
export async function findFfmpeg(cfg: FfmpegCfg, run: Runner = defaultRun): Promise<string | null> {
  const args = ffmpegProbeArgs();
  const configured = cfg.ffmpegPath?.trim();
  if (configured && (await run(configured, args))) return configured;
  if (await run("ffmpeg", args)) return "ffmpeg";
  return null;
}
