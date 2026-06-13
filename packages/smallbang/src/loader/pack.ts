import type { PackSpec, SampledInstrument, DecodedZone } from "../ir/types";
import { decodeWav } from "../engine/wav";
import { resampleLinear } from "../engine/resample";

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
