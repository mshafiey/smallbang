// src/model/arrangementModel.ts
import type { SongIR, SourceSpan } from "smallbang";
export interface ArrangementModel {
  order: { name: string; loc?: SourceSpan }[]; arrangeLoc?: SourceSpan; hasArrangeLine: boolean;
  sections: { name: string; repeat: number }[];
}
export function deriveArrangementModel(ir: SongIR): ArrangementModel {
  const sections = ir.sections.map((s) => ({ name: s.name, repeat: s.repeat }));
  const hasArrangeLine = ir.arrange.length > 0 && !!ir.arrangeLoc;
  const order = (ir.arrange.length > 0 ? ir.arrange : ir.sections.map((s) => s.name)).map((name, i) => ({
    name, loc: ir.arrangeTokenLocs?.[i],
  }));
  return { order, arrangeLoc: ir.arrangeLoc, hasArrangeLine, sections };
}
