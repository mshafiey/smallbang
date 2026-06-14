import type { PackSpec, SampledInstrument, DecodedZone } from "../ir/types";
import { decodeWav } from "../engine/wav";
import { resampleLinear } from "../engine/resample";
import { parsePack } from "../parser/pack";

// A FileResolver is injected by the host (fs in Node, fetch in the browser). The engine
// itself stays I/O-free: it never imports fs/fetch and only calls this resolver.
// A resolver may return raw WAV bytes (ArrayBuffer/Uint8Array, decoded here) or a
// pre-decoded Float32Array (e.g. for mp3, where the host owns the decode); the latter is
// assumed to already be at the engine sample rate and passes through untouched.
export type FileResolver = (relativePath: string) => Promise<ArrayBuffer | Uint8Array | Float32Array>;

const DEFAULT_AMP = { attack: 0.005, decay: 0, sustain: 1, release: 0.05 };

// Round-robin take filename convention: "name.wav" → ["name.wav","name.2.wav",...,"name.N.wav"].
// The first take keeps the bare filename; subsequent takes insert ".<n>" before the extension.
function rrName(file: string, n: number): string {
  if (n === 1) return file;
  const dot = file.lastIndexOf(".");
  return dot < 0 ? `${file}.${n}` : `${file.slice(0, dot)}.${n}${file.slice(dot)}`;
}

async function toPCM(raw: ArrayBuffer | Uint8Array | Float32Array, sampleRate: number): Promise<Float32Array> {
  if (raw instanceof Float32Array) return raw; // resolver pre-decoded (e.g. mp3)
  const { samples, sampleRate: r } = decodeWav(raw);
  return resampleLinear(samples, r, sampleRate);
}

export async function loadPack(spec: PackSpec, resolve: FileResolver, sampleRate: number): Promise<SampledInstrument> {
  const cache = new Map<string, Float32Array>(); // keyed by (file, sampleRate)
  const load = async (file: string): Promise<Float32Array> => {
    const key = `${file}@${sampleRate}`;
    let pcm = cache.get(key);
    if (!pcm) { pcm = await toPCM(await resolve(file), sampleRate); cache.set(key, pcm); }
    return pcm;
  };
  const articulations = await Promise.all(spec.articulations.map(async (art) => ({
    name: art.name,
    keyswitch: art.keyswitch,
    zones: await Promise.all(art.zones.map(async (z): Promise<DecodedZone> => {
      const n = z.roundRobin ?? 1;
      const takes = await Promise.all(Array.from({ length: n }, (_v, i) => load(rrName(z.file, i + 1))));
      return { noteLow: z.noteLow, noteHigh: z.noteHigh, velLow: z.velLow, velHigh: z.velHigh, rootNote: z.rootNote, loopStart: z.loopStart, loopEnd: z.loopEnd, takes };
    })),
  })));
  const release = spec.releaseFile ? await load(spec.releaseFile) : undefined;
  return { articulations, release, amp: spec.amp ?? DEFAULT_AMP };
}

export type PackStatus =
  | { id: string; ok: true }
  | { id: string; ok: false; reason: "missing" | "parse-error" | "missing-samples"; detail?: string };
export interface LoadPacksResult { packs: Record<string, SampledInstrument>; status: PackStatus[] }

// Resolve a set of pack ids to decoded SampledInstruments using injected resolvers (the engine
// stays I/O-free). `readManifest` returns the pack.track text, or null when the pack folder/manifest
// is absent. `resolveWav(id, file)` reads a sample (relative to that pack's folder); a throw means
// the file is missing/unreadable. A pack that fails to resolve, parse, or whose samples are missing
// is OMITTED from `packs` (so the engine renders it silent) and recorded in `status`. The `status`
// order follows the input `ids`.
export async function loadPacks(
  ids: string[],
  readManifest: (id: string) => Promise<string | null>,
  resolveWav: (id: string, file: string) => Promise<ArrayBuffer | Uint8Array | Float32Array>,
  sampleRate: number,
): Promise<LoadPacksResult> {
  const packs: Record<string, SampledInstrument> = {};
  const status: PackStatus[] = [];
  for (const id of ids) {
    let manifest: string | null;
    try { manifest = await readManifest(id); } catch { manifest = null; }
    if (manifest == null) { status.push({ id, ok: false, reason: "missing" }); continue; }
    const { spec, errors } = parsePack(manifest);
    if (!spec || errors.length > 0) {
      status.push({ id, ok: false, reason: "parse-error", detail: errors[0]?.message });
      continue;
    }
    try {
      packs[id] = await loadPack(spec, (f) => resolveWav(id, f), sampleRate);
      status.push({ id, ok: true });
    } catch (e) {
      status.push({ id, ok: false, reason: "missing-samples", detail: e instanceof Error ? e.message : String(e) });
    }
  }
  return { packs, status };
}
