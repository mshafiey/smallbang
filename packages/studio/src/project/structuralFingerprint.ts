import { parseProject } from "smallbang-sound-engine";

// A stable serialization of everything that needs a re-bake + engine swap when it changes while
// playing. Mix-block lane gain/pan and the master LEVEL are deliberately absent — applyProjectMix
// already pushes those live (setLayerMix / setClipMix / setMaster). Master PRESENCE is structural:
// removing the line has no live path (applyProjectMix only calls setMaster when non-null). Layer
// ORDER matters (the live engine's compacted indices are positional). Null while the text doesn't
// parse — callers keep the previous fingerprint and wait for valid text.
export function structuralFingerprint(text: string): string | null {
  const { spec, errors } = parseProject(text);
  if (!spec || errors.length) return null;
  return JSON.stringify({
    bpm: spec.bpm,
    hasMaster: spec.master != null,
    layers: spec.layers.map((l) => ({
      name: l.name, kind: l.kind, file: l.file,
      placements: (l.placements ?? []).map((p) => ({
        at: p.atBeat ?? null, atS: p.atSeconds ?? null, g: p.gain ?? null,
        t: p.trim ? [p.trim.startBeat, p.trim.endBeat] : null,
        f: p.fade ? [p.fade.dir, p.fade.seconds] : null,
        l: p.loop ?? false,
      })),
    })),
  });
}
