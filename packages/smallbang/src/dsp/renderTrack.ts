import { resolveSong, type Resolver } from "../engine/resolveSong";
import { renderSongToWav, type RenderOptions } from "./render";

export interface RenderTrackOptions extends RenderOptions {
  resolve?: Resolver; // resolve `use "…"` imports; default knows no modules
}

const NO_MODULES: Resolver = async () => null;

// High-level entry: `.track` text -> 16-bit mono WAV bytes. Pure (no DOM, no fs).
// Throws if the song fails to parse/resolve (the message is the first error).
export async function renderTrackToWav(text: string, opts: RenderTrackOptions = {}): Promise<Uint8Array> {
  const { ir, errors } = await resolveSong(text, opts.resolve ?? NO_MODULES);
  if (!ir) {
    const e = errors[0];
    throw new Error(e ? (e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message) : "Nothing to render.");
  }
  return renderSongToWav(ir, opts);
}
