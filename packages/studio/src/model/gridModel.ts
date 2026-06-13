// packages/studio/src/model/gridModel.ts
import type { SongIR, Step, SourceSpan } from "smallbang";

export type CellValue = "rest" | "ghost" | "hit" | "accent" | "note" | "other";
export interface GridCell { value: CellValue; display: string; loc?: SourceSpan; editable: boolean; pitch?: number }
export interface GridRow { name: string; kind: "drum" | "pitched"; loc?: SourceSpan; cells: GridCell[] }
export interface StepGridModel { steps: number; sections: { name: string; rows: GridRow[] }[] }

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
  const editable = !!step.loc && step.roll == null && step.prob == null && step.pitches.length === 1 && step.glideTo == null;
  return { value: "note", display: "", loc: step.loc, editable, pitch: step.pitches[0] };
}

export function deriveGridModel(ir: SongIR): StepGridModel {
  const sections = ir.sections.map((sec) => ({
    name: sec.name,
    rows: sec.tracks.map((t): GridRow => {
      const cells = t.steps.map(cellOf);
      // Shared-loc dedupe: any cell whose loc equals an adjacent cell's loc (e.g. a `x*2`/`3.` run
      // sharing one source token) cannot be individually edited.
      for (let i = 0; i < cells.length; i++) {
        if ((i > 0 && sameLoc(cells[i].loc, cells[i - 1].loc)) || (i < cells.length - 1 && sameLoc(cells[i].loc, cells[i + 1].loc))) {
          cells[i].editable = false;
        }
      }
      return { name: t.name, kind: t.kind, loc: t.loc, cells };
    }),
  }));
  return { steps: ir.steps, sections };
}
