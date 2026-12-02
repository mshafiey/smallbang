import { parseProject, parseTrack, loadPacks, referencedSamplePacks, type LoadPacksResult } from "smallbang-sound-engine";

export type ReadText = (rel: string) => Promise<string | null>;
export type ReadBytes = (rel: string) => Promise<Uint8Array>;

// Discover the sample packs referenced across a project's note layers and load them.
// Convention: pack `id` → `packs/<id>/pack.track`, with its .wav files relative to that folder.
// `readText`/`readBytes` resolve a project-relative path (the caller enforces no path-escape).
export async function resolveProjectPacks(
  projectText: string, readText: ReadText, readBytes: ReadBytes, sampleRate: number,
): Promise<LoadPacksResult> {
  const { spec } = parseProject(projectText);
  const ids = new Set<string>();
  if (spec) {
    for (const layer of spec.layers) {
      if (layer.kind !== "note") continue;
      const text = await readText(layer.file);
      if (text == null) continue;
      const ir = parseTrack(text).ir;
      if (ir) for (const id of referencedSamplePacks(ir)) ids.add(id);
    }
  }
  const readManifest = (id: string) => readText(`packs/${id}/pack.track`);
  const resolveWav = (id: string, file: string) => readBytes(`packs/${id}/${file}`);
  return loadPacks([...ids], readManifest, resolveWav, sampleRate);
}
