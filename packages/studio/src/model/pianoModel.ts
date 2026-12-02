// packages/studio/src/model/pianoModel.ts
import type { SongIR, SourceSpan } from "smallbang-sound-engine";

export interface PianoNote { row: string; step: number; gateSteps: number; pitch: number; loc?: SourceSpan; editable: boolean }
export interface PianoRollModel { steps: number; scale?: { root: string; flavour: string }; sections: { name: string; notes: PianoNote[] }[] }

export function derivePianoModel(ir: SongIR): PianoRollModel {
  const sections = ir.sections.map((sec) => {
    const notes: PianoNote[] = [];
    for (const t of sec.tracks) {
      if (t.kind !== "pitched") continue;
      for (let i = 0; i < t.steps.length; i++) {
        const s = t.steps[i];
        if (s.type !== "note") continue;
        // gateSteps = 1 + consecutive following holds within this row
        let g = 1; while (i + g < t.steps.length && t.steps[i + g].type === "hold") g++;
        const editable = !!s.loc && s.roll == null && s.prob == null && s.pitches.length === 1 && s.glideTo == null;
        notes.push({ row: t.name, step: i, gateSteps: g, pitch: s.pitches[0], loc: s.loc, editable });
      }
    }
    return { name: sec.name, notes };
  });
  return { steps: ir.steps, scale: ir.scale ? { root: ir.scale.root, flavour: ir.scale.flavour } : undefined, sections };
}
