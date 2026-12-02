// packages/studio/src/model/gridModel.ts
import type { SongIR, Step, SourceSpan } from "smallbang-sound-engine";

export type CellValue = "rest" | "ghost" | "hit" | "accent" | "note" | "other";
// `source` is the verbatim source token at the cell's loc (e.g. "1+3+5", "_", "x?", "*2"). It lets
// read-only cells (chords/holds/rolls/cycles) show what's actually in the code instead of a blank.
export interface GridCell { value: CellValue; display: string; loc?: SourceSpan; editable: boolean; pitch?: number; pitches?: number[]; chordEditable?: boolean; source?: string }
export interface GridRow { name: string; kind: "drum" | "pitched"; loc?: SourceSpan; cells: GridCell[] }
export interface StepGridModel { steps: number; scale?: { root: string; flavour: string }; sections: { name: string; loc?: SourceSpan; rows: GridRow[] }[] }

function sameLoc(a?: SourceSpan, b?: SourceSpan): boolean {
  return !!a && !!b && a.line === b.line && a.startCol === b.startCol && a.endCol === b.endCol;
}

function cellOf(step: Step): GridCell {
  // value + base editability from the step type; shared-loc dedupe happens at the row level.
  if (step.type === "rest") return { value: "rest", display: ".", loc: step.loc, editable: !!step.loc };
  if (step.type === "hold") return { value: "other", display: "_", loc: step.loc, editable: false };
  if (step.type === "cycle" || step.type === "choice") return { value: "other", display: "", loc: step.loc, editable: false };
  if (step.type === "hit") {
    // These thresholds classify the standard o/x/X levels (0.5/0.8/1.0). `@N`-annotated hits may
    // classify approximately — this is display only and never affects the surgical edit, which
    // replaces the whole token span.
    const v: CellValue = step.velocity >= 0.95 ? "accent" : step.velocity <= 0.6 ? "ghost" : "hit";
    const editable = !!step.loc && step.roll == null && step.prob == null;
    return { value: v, display: v === "accent" ? "X" : v === "ghost" ? "o" : "x", loc: step.loc, editable };
  }
  // note
  const clean = !!step.loc && step.roll == null && step.prob == null && step.glideTo == null;
  return {
    value: "note", display: "", loc: step.loc,
    editable: clean && step.pitches.length === 1,
    chordEditable: clean && step.pitches.length > 1,
    pitch: step.pitches[0], pitches: [...step.pitches],
  };
}

export function deriveGridModel(ir: SongIR, text?: string): StepGridModel {
  const lines = text?.split(/\r?\n/);
  const tokenAt = (loc?: SourceSpan): string | undefined =>
    loc && lines ? lines[loc.line - 1]?.slice(loc.startCol, loc.endCol) : undefined;
  const sections = ir.sections.map((sec) => ({
    name: sec.name,
    loc: sec.loc,
    rows: sec.tracks.map((t): GridRow => {
      const cells = t.steps.map(cellOf);
      for (const c of cells) c.source = tokenAt(c.loc);
      // Shared-loc dedupe: any cell whose loc equals an adjacent cell's loc (e.g. a `x*2`/`3.` run
      // sharing one source token) cannot be individually edited.
      for (let i = 0; i < cells.length; i++) {
        if ((i > 0 && sameLoc(cells[i].loc, cells[i - 1].loc)) || (i < cells.length - 1 && sameLoc(cells[i].loc, cells[i + 1].loc))) {
          cells[i].editable = false;
          cells[i].chordEditable = false;
        }
      }
      return { name: t.name, kind: t.kind, loc: t.loc, cells };
    }),
  }));
  return { steps: ir.steps, scale: ir.scale ? { root: ir.scale.root, flavour: ir.scale.flavour } : undefined, sections };
}
